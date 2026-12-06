// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Id, IMorpho, MarketParams} from "morpho-blue/interfaces/IMorpho.sol";
import {IOracle} from "morpho-blue/interfaces/IOracle.sol";
import {MarketParamsLib} from "morpho-blue/libraries/MarketParamsLib.sol";
import {MorphoBalancesLib} from "morpho-blue/libraries/periphery/MorphoBalancesLib.sol";
import {MorphoLib} from "morpho-blue/libraries/periphery/MorphoLib.sol";
import {FixedPointMathLib as FPM} from "solady/utils/FixedPointMathLib.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";
import {SafeCastLib} from "solady/utils/SafeCastLib.sol";
import {Hts} from "./libraries/Hts.sol";

/// @dev An HTS token through its ERC-20 facade.
interface IFacade {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function approve(address spender, uint256 amount) external returns (bool);
}

/// @title MorphoGuardian
/// @notice An owner lets an agent protect their borrow position on one Morpho Blue market (WHBAR collateral, USDC
/// loan). When the position's health falls under the owner's trigger, the agent may repay part of the debt with the
/// owner's USDC, or add the owner's WHBAR as collateral, on the owner's behalf: up to a dollar size per action and a
/// budget, and never more than it takes to bring health back to the owner's target. Health is the most the position
/// may borrow (collateral × oracle price × LLTV) over what it owes; 1.0 is Morpho's liquidation line.
///
/// The owner's tokens move only under their own allowance to this contract and pass straight through to Morpho; this
/// contract holds nothing between actions. The owner can change or revoke the guard at any time, and nothing here
/// stops anyone, guarded or not, from being liquidated by Morpho's own rules.
contract MorphoGuardian is ReentrancyGuard {
    using MarketParamsLib for MarketParams;
    using MorphoBalancesLib for IMorpho;
    using MorphoLib for IMorpho;
    using SafeCastLib for uint256;

    uint256 internal constant BPS = 10_000;
    uint256 internal constant WAD = 1e18;
    uint256 internal constant ORACLE_PRICE_SCALE = 1e36;
    /// @notice Health reported for a position that owes nothing.
    uint256 public constant NO_DEBT = type(uint32).max;
    /// @notice HTS `TOKEN_ALREADY_ASSOCIATED_TO_ACCOUNT`.
    int64 internal constant ALREADY_ASSOCIATED = 194;

    struct Guard {
        address agent;
        uint32 triggerBps; // health × 10,000 under which the agent may act (12,500 = 1.25)
        uint32 targetBps; // health an action may restore, no higher (15,000 = 1.50)
        uint32 actions;
        uint64 perActionUsd; // USDC units (6 decimals), per repay or top-up
        uint64 budgetLeftUsd;
        uint64 spentUsd;
        uint64 until; // unix seconds; 0 = until revoked
    }

    IMorpho public immutable MORPHO;
    address public immutable USDC;
    address public immutable WHBAR;
    address public immutable ORACLE;
    address public immutable IRM;
    uint256 public immutable LLTV;
    Id public immutable MARKET_ID;
    address public immutable ADMIN;

    mapping(address owner => Guard) internal _guards;

    event Guarded(
        address indexed owner,
        address indexed agent,
        uint256 perActionUsd,
        uint256 budgetUsd,
        uint256 triggerBps,
        uint256 targetBps,
        uint256 until
    );
    event Revoked(address indexed owner);
    event Repaid(
        address indexed owner,
        address indexed agent,
        uint256 assets,
        uint256 healthBeforeBps,
        uint256 healthAfterBps,
        uint64 decisionSeq
    );
    event ToppedUp(
        address indexed owner,
        address indexed agent,
        uint256 whbar,
        uint256 usdValue,
        uint256 healthBeforeBps,
        uint256 healthAfterBps,
        uint64 decisionSeq
    );

    error BadGuard();
    error NotAgent();
    error GuardEnded();
    error HealthyEnough(uint256 healthBps, uint256 triggerBps);
    error NothingToDo();
    error PullFailed();
    error PayFailed();
    error NotAdmin();
    error AssociationFailed(int64 code);

    constructor(IMorpho morpho, MarketParams memory params) {
        MORPHO = morpho;
        USDC = params.loanToken;
        WHBAR = params.collateralToken;
        ORACLE = params.oracle;
        IRM = params.irm;
        LLTV = params.lltv;
        MARKET_ID = params.id();
        ADMIN = msg.sender;
        // Contracts associate themselves at creation rather than rely on automatic association (spike.md #4).
        _associate(params.loanToken);
        _associate(params.collateralToken);
    }

    /// @notice Lets Morpho take the USDC and WHBAR this contract passes through. An HTS approve from a contract costs
    /// about 0.7M gas, so each standing allowance is set once, after deploy.
    function prepare(uint256 allowance) external {
        if (msg.sender != ADMIN) revert NotAdmin();
        if (!IFacade(USDC).approve(address(MORPHO), allowance)) revert PayFailed();
        if (!IFacade(WHBAR).approve(address(MORPHO), allowance)) revert PayFailed();
    }

    /// @notice The market this contract guards positions on.
    function marketParams() public view returns (MarketParams memory) {
        return MarketParams({loanToken: USDC, collateralToken: WHBAR, oracle: ORACLE, irm: IRM, lltv: LLTV});
    }

    /// @notice The owner's guard: who may act, when, and how much is left.
    function guardOf(address owner) external view returns (Guard memory) {
        return _guards[owner];
    }

    /// @notice A position's health × 10,000 (`NO_DEBT` when it owes nothing), its debt with interest to this second,
    /// its collateral and the oracle price Morpho uses.
    function health(address owner)
        public
        view
        returns (uint256 healthBps, uint256 debt, uint256 collateral, uint256 price)
    {
        debt = MORPHO.expectedBorrowAssets(marketParams(), owner);
        collateral = MORPHO.collateral(MARKET_ID, owner);
        price = IOracle(ORACLE).price();
        healthBps = debt == 0 ? NO_DEBT : FPM.fullMulDiv(_maxBorrow(collateral, price), BPS, debt);
    }

    /// @notice The owner lets `agent` act on their position under these terms, replacing any earlier guard.
    /// @param perActionUsd USDC units an action may spend at most (a top-up counts its WHBAR at the oracle price).
    /// @param budgetUsd USDC units all actions together may spend.
    /// @param triggerBps Health × 10,000 under which the agent may act; at least 1.0.
    /// @param targetBps Health × 10,000 an action may restore; above the trigger.
    /// @param until Unix seconds after which the guard ends; 0 = until revoked.
    function guard(
        address agent,
        uint256 perActionUsd,
        uint256 budgetUsd,
        uint256 triggerBps,
        uint256 targetBps,
        uint256 until
    ) external {
        if (
            agent == address(0) || agent == msg.sender || perActionUsd == 0 || budgetUsd < perActionUsd
                || triggerBps < BPS || targetBps <= triggerBps || targetBps > 10 * BPS
                || (until != 0 && until <= block.timestamp)
        ) revert BadGuard();
        _guards[msg.sender] = Guard({
            agent: agent,
            triggerBps: triggerBps.toUint32(),
            targetBps: targetBps.toUint32(),
            actions: 0,
            perActionUsd: perActionUsd.toUint64(),
            budgetLeftUsd: budgetUsd.toUint64(),
            spentUsd: 0,
            until: until.toUint64()
        });
        emit Guarded(msg.sender, agent, perActionUsd, budgetUsd, triggerBps, targetBps, until);
    }

    /// @notice The owner ends their guard; the agent can no longer act for them.
    function revoke() external {
        delete _guards[msg.sender];
        emit Revoked(msg.sender);
    }

    /// @notice The owner's agent repays up to `assets` of the owner's debt with the owner's USDC, while health is
    /// under the trigger: capped by the guard's size per action, its budget left, and what restores the target.
    /// @return repaid USDC units that left the owner's wallet for Morpho.
    function repayFor(address owner, uint256 assets, uint64 decisionSeq)
        external
        nonReentrant
        returns (uint256 repaid)
    {
        Guard storage g = _activeGuard(owner);
        (uint256 before, uint256 debt, uint256 collateral, uint256 price) = health(owner);
        if (before >= g.triggerBps) revert HealthyEnough(before, g.triggerBps);
        uint256 atTarget = FPM.fullMulDiv(_maxBorrow(collateral, price), BPS, g.targetBps);
        uint256 need = debt > atTarget ? debt - atTarget : 0;
        repaid = FPM.min(FPM.min(assets, need), FPM.min(g.perActionUsd, g.budgetLeftUsd));
        if (repaid == 0) revert NothingToDo();

        _pull(USDC, owner, repaid);
        MarketParams memory params = marketParams();
        if (repaid >= debt) {
            // The whole debt: repay by shares so no dust is left, and send back what interest rounding didn't need.
            // forge-lint: disable-next-line(unused-return)
            (uint256 used,) = MORPHO.repay(params, 0, MORPHO.borrowShares(MARKET_ID, owner), owner, "");
            if (used < repaid && !IFacade(USDC).transfer(owner, repaid - used)) revert PayFailed();
            repaid = used;
        } else {
            // forge-lint: disable-next-line(unused-return)
            MORPHO.repay(params, repaid, 0, owner, "");
        }
        g.budgetLeftUsd -= repaid.toUint64();
        g.spentUsd += repaid.toUint64();
        g.actions += 1;
        (uint256 afterBps,,,) = health(owner);
        emit Repaid(owner, msg.sender, repaid, before, afterBps, decisionSeq);
    }

    /// @notice The owner's agent adds up to `whbar` of the owner's WHBAR to the position's collateral, while health
    /// is under the trigger: capped by the guard's size per action and budget (at the oracle price) and by what
    /// restores the target.
    /// @return added WHBAR units (8 decimals) moved from the owner's wallet into the position.
    function topUpFor(address owner, uint256 whbar, uint64 decisionSeq) external nonReentrant returns (uint256 added) {
        Guard storage g = _activeGuard(owner);
        (uint256 before, uint256 debt, uint256 collateral, uint256 price) = health(owner);
        if (before >= g.triggerBps) revert HealthyEnough(before, g.triggerBps);
        // Collateral at which health equals the target: debt × target ÷ (price × LLTV).
        uint256 atTarget = FPM.fullMulDivUp(
            FPM.fullMulDivUp(FPM.fullMulDivUp(debt, g.targetBps, BPS), WAD, LLTV), ORACLE_PRICE_SCALE, price
        );
        uint256 need = atTarget > collateral ? atTarget - collateral : 0;
        uint256 usdCap = FPM.min(g.perActionUsd, g.budgetLeftUsd);
        uint256 capWhbar = FPM.fullMulDiv(usdCap, ORACLE_PRICE_SCALE, price);
        added = FPM.min(FPM.min(whbar, need), capWhbar);
        if (added == 0) revert NothingToDo();
        uint256 usdValue = FPM.fullMulDivUp(added, price, ORACLE_PRICE_SCALE);
        if (usdValue > usdCap) usdValue = usdCap;

        _pull(WHBAR, owner, added);
        MORPHO.supplyCollateral(marketParams(), added, owner, "");
        g.budgetLeftUsd -= usdValue.toUint64();
        g.spentUsd += usdValue.toUint64();
        g.actions += 1;
        (uint256 afterBps,,,) = health(owner);
        emit ToppedUp(owner, msg.sender, added, usdValue, before, afterBps, decisionSeq);
    }

    function _activeGuard(address owner) internal view returns (Guard storage g) {
        g = _guards[owner];
        if (g.agent == address(0) || msg.sender != g.agent) revert NotAgent();
        if (g.until != 0 && block.timestamp > g.until) revert GuardEnded();
    }

    /// @dev Morpho's borrowing limit for a position: collateral × price ÷ 1e36 × LLTV ÷ 1e18, rounded down as Morpho does.
    function _maxBorrow(uint256 collateral, uint256 price) internal view returns (uint256) {
        return FPM.mulWad(FPM.fullMulDiv(collateral, price, ORACLE_PRICE_SCALE), LLTV);
    }

    function _pull(address token, address from, uint256 amount) internal {
        // `from` is always the guarded owner, reached only through `_activeGuard` (their own guard naming the caller),
        // and only up to their own allowance to this contract. The HTS facade reverts without data when short.
        // forge-lint: disable-next-line(arbitrary-send-erc20)
        try IFacade(token).transferFrom(from, address(this), amount) returns (bool pulled) {
            if (!pulled) revert PullFailed();
        } catch {
            revert PullFailed();
        }
    }

    function _associate(address token) internal {
        int64 code = Hts.associate(address(this), token);
        if (code != Hts.SUCCESS && code != ALREADY_ASSOCIATED) revert AssociationFailed(code);
    }
}
