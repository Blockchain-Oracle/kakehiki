// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {CommonBase} from "forge-std/Base.sol";
import {StdUtils} from "forge-std/StdUtils.sol";
import {Vm} from "forge-std/Vm.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {console2} from "forge-std/console2.sol";
import {HouseVault} from "../src/HouseVault.sol";
import {PriceGate} from "../src/PriceGate.sol";
import {RoundBook} from "../src/RoundBook.sol";
import {DoraCommittee, DoraCommitteeData, DoraFeed, DoraProof} from "../src/interfaces/ISupraOraclePullV2.sol";
import {KakehikiTest} from "./Base.t.sol";
import {MockUsdc} from "./mocks/MockUsdc.sol";

/// @dev Drives the book the way traders, agents, the keeper, a stopped keeper, wallets that can't receive and the
/// owner would: every action is attempted and a refusal is simply skipped. It counts each `PositionPaid` per
/// position, so a second payment of any position is caught.
contract BookHandler is CommonBase, StdUtils {
    uint256 internal constant GRID = 300;

    RoundBook internal immutable BOOK;
    HouseVault internal immutable VAULT;
    PriceGate internal immutable GATE;
    MockUsdc internal immutable USDC;
    address internal immutable OWNER;
    address internal immutable HOUSE;
    address internal immutable AGENT;
    address[3] internal actors;
    uint32[3] internal pairs = [uint32(18), uint32(19), uint32(432)];
    uint16[3] internal decimals = [uint16(8), uint16(8), uint16(18)];

    uint256[3] public price;
    uint256 public lastBoundary;
    uint256 internal entropy;
    bool public doublePaid;
    mapping(uint64 position => uint256) public paidTimes;
    mapping(bytes4 action => uint256) public calls;
    /// @dev How often each outcome really happened (events of calls that succeeded), to show the run reaches them.
    mapping(bytes32 topic => uint256) public seen;
    uint256 public claimablesMade;
    uint256 public partialFills;
    uint256 public houseFees;
    uint256 public houseHolds;
    uint256 public paidInPieces;

    constructor(
        RoundBook book,
        HouseVault vault,
        PriceGate gate,
        MockUsdc usdc,
        address[3] memory actors_,
        address owner,
        address house_,
        address agent,
        uint256[3] memory prices
    ) {
        (BOOK, VAULT, GATE, USDC, OWNER, HOUSE, AGENT) = (book, vault, gate, usdc, owner, house_, agent);
        actors = actors_;
        price = prices;
        lastBoundary = vm.getBlockTimestamp() / GRID * GRID;
    }

    modifier recorded() {
        calls[msg.sig]++;
        vm.recordLogs();
        _;
        _tally(vm.getRecordedLogs());
    }

    // ───────────────────────────── traders and agents ─────────────────────────────

    function enterNext(uint256 who, uint256 asset, bool fifteen, bool up, uint256 stake, bool viaAgent)
        external
        recorded
    {
        uint256 cadence = fifteen ? 900 : 300;
        uint256 startTs = (vm.getBlockTimestamp() / cadence + 1) * cadence;
        stake = bound(stake, 300_000, 1_000_000);
        if (viaAgent) {
            vm.prank(AGENT);
            try BOOK.enterFor(actors[0], uint8(asset % 3), cadence, startTs, up, stake, 0) {}
            catch {
                _drop();
            }
        } else {
            vm.prank(actors[who % 3]);
            try BOOK.enter(uint8(asset % 3), cadence, startTs, up, stake, 0) {}
            catch {
                _drop();
            }
        }
    }

    /// @dev A live request on the running round, waiting first for its opening price to be final when it can; with
    /// `fillNow` the keeper fills it at once, as it does in production.
    function requestLive(
        uint256 who,
        uint256 asset,
        bool fifteen,
        bool up,
        uint256 stake,
        uint256 maxPrice,
        bool viaAgent,
        bool fillNow
    ) external recorded {
        uint256 cadence = fifteen ? 900 : 300;
        uint8 a = uint8(asset % 3);
        uint256 startTs = vm.getBlockTimestamp() / cadence * cadence;
        (,,, bool opened,) = GATE.priceAt(pairs[a], startTs);
        // A round whose opening price the keeper missed, or whose lane is about to close, never takes a request:
        // the trader waits for the next one, as the app would send them.
        if (!opened || vm.getBlockTimestamp() + 60 > startTs + cadence) startTs += cadence;
        if (vm.getBlockTimestamp() < startTs + 31) _advance(startTs + 31 - vm.getBlockTimestamp(), true);
        stake = bound(stake, 300_000, 1_000_000);
        maxPrice = bound(maxPrice, 0.3e18, 0.95e18);
        uint64 id;
        if (viaAgent) {
            vm.prank(AGENT);
            try BOOK.requestEnterFor(actors[0], a, cadence, startTs, up, stake, maxPrice) returns (uint64 made) {
                id = made;
            } catch {
                _drop();
            }
        } else {
            vm.prank(actors[who % 3]);
            try BOOK.requestEnter(a, cadence, startTs, up, stake, maxPrice) returns (uint64 made) {
                id = made;
            } catch {
                _drop();
            }
        }
        if (id != 0 && fillNow) _fill(id, stake);
    }

    function fill(uint256 msSeed) external recorded {
        uint64 id = _newestPending();
        if (id != 0) _fill(id, msSeed);
    }

    function expire() external recorded {
        uint64 id = _newestPending();
        if (id == 0) return;
        uint256 due = uint256(BOOK.requests(id).createdAt) + 21;
        if (vm.getBlockTimestamp() < due) _advance(due - vm.getBlockTimestamp(), true);
        try BOOK.expire(id) {}
        catch {
            _drop();
        }
    }

    function sellBack(uint256 msSeed) external recorded {
        uint64 n = BOOK.positionCount();
        for (uint64 pid = n; pid > 0 && pid + 8 > n; --pid) {
            RoundBook.Position memory p = BOOK.positions(pid);
            if (p.status != RoundBook.PositionStatus.Open) continue;
            vm.prank(p.owner);
            try BOOK.requestSellBack(pid, 0) returns (uint64 sid) {
                uint8 asset = BOOK.rounds(p.round).asset;
                uint256 ms = (vm.getBlockTimestamp() + 1) * 1000 + msSeed % 2000;
                try BOOK.fillSellBack(sid, _proof(asset, _spot(asset, msSeed), ms)) {}
                catch {
                    _drop();
                }
                return;
            } catch {
                _drop();
            }
        }
    }

    // ───────────────────────────── finishing and paying ─────────────────────────────

    function payRound(uint256 roundSeed, uint256 budget) external recorded {
        uint32 n = BOOK.roundCount();
        if (n == 0) return;
        uint32 idx = uint32(1 + roundSeed % n);
        try BOOK.payRound(idx, bound(budget, 1, 3)) returns (bool done) {
            // The budget ran out part-way down the round's list; a later call carries on from its cursor.
            if (!done) ++paidInPieces;
        } catch {
            _drop();
        }
    }

    function collect(uint256 a, uint256 b) external recorded {
        uint64 n = BOOK.positionCount();
        if (n == 0) return;
        uint64[] memory ids = new uint64[](2);
        (ids[0], ids[1]) = (uint64(1 + a % n), uint64(1 + b % n));
        try BOOK.collect(ids) {}
        catch {
            _drop();
        }
    }

    function sweep(uint256 roundSeed, uint256 budget) external recorded {
        uint32 n = BOOK.roundCount();
        if (n == 0) return;
        RoundBook.Round memory r = BOOK.rounds(uint32(1 + roundSeed % n));
        try BOOK.sweep((uint256(r.startTs) + r.cadence + 600) / 1 hours, bound(budget, 1, 6)) {}
        catch {
            _drop();
        }
    }

    function claim(uint256 who, uint256 to) external recorded {
        address account = actors[who % 3];
        if (VAULT.claimable(account) == 0) return;
        vm.prank(account);
        try VAULT.claim(to % 2 == 0 ? account : actors[(to / 2) % 3]) {}
        catch {
            _drop();
        }
    }

    // ───────────────────────────── the world ─────────────────────────────

    /// @dev Moves time forward up to ~7 minutes; the keeper records each boundary it passes unless it is down.
    function advance(uint256 secondsSeed, uint8 keeperSeed) external recorded {
        _advance(bound(secondsSeed, 1, 400), keeperSeed % 4 != 0);
    }

    /// @dev A wallet that can't receive, one time in three: frozen or unassociated; otherwise fine again.
    function trouble(uint256 who, uint8 kind) external recorded {
        address account = actors[who % 3];
        USDC.setFrozen(account, kind % 6 == 1);
        USDC.setUnassociated(account, kind % 6 == 2);
    }

    /// @dev The owner takes up to a tenth of the free capital, or tops the vault up.
    function treasury(uint256 amount, bool topUp) external recorded {
        if (topUp) {
            amount = bound(amount, 1e6, 20e6);
            USDC.mint(OWNER, amount);
            vm.prank(OWNER);
            VAULT.deposit(amount);
            return;
        }
        uint256 free = VAULT.free() / 10;
        if (free == 0) return;
        vm.prank(OWNER);
        try VAULT.withdraw(OWNER, bound(amount, 1, free)) {}
        catch {
            _drop();
        }
    }

    /// @dev The House moves an asset's spread and skew ceiling anywhere in their bounds, and one time in four holds
    ///      new risk (A9).
    function houseMove(uint256 spreadSeed, uint256 skewSeed, uint8 assetSeed, uint8 holdSeed) external recorded {
        vm.startPrank(HOUSE);
        // forge-lint: disable-next-line(unsafe-typecast)
        BOOK.setSpread(assetSeed % 3, uint64(bound(spreadSeed, BOOK.BASE_SPREAD(), BOOK.MAX_SPREAD()))); // <= 0.1e18
        uint256 skewMicro = bound(skewSeed, BOOK.BASE_SKEW() / 1e12, BOOK.MAX_SKEW() / 1e12);
        // forge-lint: disable-next-line(unsafe-typecast)
        BOOK.setSkew(assetSeed % 3, uint64(skewMicro * 1e12)); // <= 0.1e18
        VAULT.setHouseHold(holdSeed % 4 == 0);
        vm.stopPrank();
    }

    /// @dev After a run: the keeper comes back, every request expires, every round finishes and pays.
    function finishEverything() external recorded {
        for (uint256 a; a < 3; ++a) {
            USDC.setFrozen(actors[a], false);
            USDC.setUnassociated(actors[a], false);
        }
        _advance(2 hours, false);
        for (uint64 id = 1; id <= BOOK.requestCount(); ++id) {
            if (BOOK.requests(id).status == RoundBook.RequestStatus.Pending) BOOK.expire(id);
        }
        for (uint32 idx = 1; idx <= BOOK.roundCount(); ++idx) {
            BOOK.payRound(idx, type(uint256).max);
        }
    }

    // ───────────────────────────── internal ─────────────────────────────

    /// @dev Foundry records events from reverted calls too; a refused action's events never happened.
    function _drop() internal {
        vm.getRecordedLogs();
    }

    /// @dev Fills `id` with the observation the keeper would use, 1–3 s after the request.
    function _fill(uint64 id, uint256 msSeed) internal {
        RoundBook.EntryRequest memory q = BOOK.requests(id);
        uint8 asset = BOOK.rounds(q.round).asset;
        uint256 ms = (uint256(q.createdAt) + 1) * 1000 + msSeed % 2000;
        try BOOK.fill(id, _proof(asset, _spot(asset, msSeed), ms)) {}
        catch {
            _drop();
        }
    }

    /// @dev Counts what really happened: each book event, a second payment of any position, payments that became
    /// claimable, fills that bought less than the stake (D34) and house fees taken.
    function _tally(Vm.Log[] memory logs) internal {
        for (uint256 i; i < logs.length; ++i) {
            bytes32 topic = logs[i].topics[0];
            if (logs[i].emitter == address(VAULT) && topic == HouseVault.HouseFee.selector) {
                (, uint256 fee) = abi.decode(logs[i].data, (uint256, uint256));
                if (fee > 0) ++houseFees;
            }
            if (logs[i].emitter == address(VAULT) && topic == HouseVault.HouseHoldSet.selector) {
                if (abi.decode(logs[i].data, (bool))) ++houseHolds;
            }
            if (logs[i].emitter != address(BOOK)) continue;
            ++seen[topic];
            if (topic == RoundBook.EntryFilled.selector) {
                (,,,, uint256 refund,) =
                    abi.decode(logs[i].data, (address, uint256, uint256, uint256, uint256, uint256));
                if (refund > 0) ++partialFills;
            } else if (topic == RoundBook.PositionPaid.selector) {
                uint64 id = uint64(uint256(logs[i].topics[1]));
                if (++paidTimes[id] > 1) doublePaid = true;
                (,, int64 code) = abi.decode(logs[i].data, (uint256, bool, int64));
                if (code != 22) ++claimablesMade;
            }
        }
    }

    /// @dev The price a second or two into the round: the last boundary's price moved up to ±0.3%, so fills land
    /// cheap, dear and in between.
    function _spot(uint8 asset, uint256 seed) internal view returns (uint256) {
        return price[asset] * (10_000 + uint256(keccak256(abi.encode(seed, asset))) % 61 - 30) / 10_000;
    }

    /// @dev The newest of the last eight requests still waiting, or 0.
    function _newestPending() internal view returns (uint64) {
        uint64 n = BOOK.requestCount();
        for (uint64 id = n; id > 0 && id + 8 > n; --id) {
            if (BOOK.requests(id).status == RoundBook.RequestStatus.Pending) return id;
        }
        return 0;
    }

    function _advance(uint256 dt, bool keeperUp) internal {
        uint256 target = vm.getBlockTimestamp() + dt;
        for (uint256 b = lastBoundary + GRID; b <= target; b += GRID) {
            vm.warp(b + 1);
            _movePrices(b);
            if (keeperUp) _recordBoundary(b);
            lastBoundary = b;
        }
        if (target > vm.getBlockTimestamp()) vm.warp(target);
    }

    /// @dev ±20 bps a boundary; one time in 41 the price does not move, so ties happen.
    function _movePrices(uint256 b) internal {
        entropy = uint256(keccak256(abi.encode(entropy, b)));
        for (uint256 a; a < 3; ++a) {
            uint256 step = uint256(keccak256(abi.encode(entropy, a))) % 41;
            price[a] = price[a] * (10_000 + step - 20) / 10_000;
        }
    }

    /// @dev Records every pair at `b`; each pair is missed one time in eight (its rounds through `b` then void).
    function _recordBoundary(uint256 b) internal {
        uint256 skip = entropy % 8 < 3 ? entropy % 8 : 3;
        DoraFeed[] memory feeds = new DoraFeed[](skip < 3 ? 2 : 3);
        uint256 n;
        for (uint256 a; a < 3; ++a) {
            if (a == skip) continue;
            feeds[n++] = DoraFeed(pairs[a], uint128(price[a]), uint64(b * 1000 + entropy % 5000), decimals[a], 1);
        }
        try GATE.recordPrice(b, _encode(feeds)) {}
        catch {
            _drop();
        }
    }

    function _proof(uint8 asset, uint256 p, uint256 ms) internal view returns (bytes memory) {
        DoraFeed[] memory feeds = new DoraFeed[](1);
        feeds[0] = DoraFeed(pairs[asset], uint128(p), uint64(ms), decimals[asset], 1);
        return _encode(feeds);
    }

    function _encode(DoraFeed[] memory feeds) internal pure returns (bytes memory) {
        DoraProof memory proof;
        proof.committees = new DoraCommittee[](1);
        proof.committees[0] = DoraCommittee(
            1, bytes32(0), [uint256(1), uint256(2)], DoraCommitteeData(feeds, new bytes32[](0), new bool[](0))
        );
        return abi.encode(proof);
    }
}

/// @dev One stateful run (context/acceptance/S01.md): after any sequence of entries, requests, fills, expiries,
/// sell-backs, settlements, voids, partial payouts, claims, withdrawals and wallets that can't receive, the vault is
/// solvent, its ledger equals what the book's own rounds and positions add up to, and no position is paid twice.
/// Afterwards everything can still finish: nothing stays reserved, escrowed or owed except claimable balances.
contract SolvencyInvariantTest is KakehikiTest {
    BookHandler internal handler;

    function setUp() public override {
        super.setUp();
        // Chainlink stale: the bands are off, so the random walk is never refused.
        _setChainlink(1);
        vm.prank(alice);
        policy.set(agent, 1e6, 1_000e6, 7, 3, 0);
        handler =
            new BookHandler(book, vault, gate, usdc, [alice, bob, carol], owner, house, agent, [P_BTC, P_ETH, P_HBAR]);

        bytes4[] memory selectors = new bytes4[](13);
        selectors[0] = BookHandler.enterNext.selector;
        selectors[1] = BookHandler.requestLive.selector;
        selectors[2] = BookHandler.fill.selector;
        selectors[3] = BookHandler.expire.selector;
        selectors[4] = BookHandler.sellBack.selector;
        selectors[5] = BookHandler.payRound.selector;
        selectors[6] = BookHandler.collect.selector;
        selectors[7] = BookHandler.sweep.selector;
        selectors[8] = BookHandler.claim.selector;
        selectors[9] = BookHandler.advance.selector;
        selectors[10] = BookHandler.trouble.selector;
        selectors[11] = BookHandler.treasury.selector;
        selectors[12] = BookHandler.houseMove.selector;
        targetSelector(StdInvariant.FuzzSelector({addr: address(handler), selectors: selectors}));
        targetContract(address(handler));
    }

    /// forge-config: default.invariant.runs = 64
    /// forge-config: default.invariant.depth = 100
    function invariant_solventAndTheLedgerAddsUp() public view {
        assertGe(vault.cash(), vault.reserved() + vault.owed() + vault.escrowed(), "cash covers what is locked");
        assertEq(usdc.balanceOf(address(vault)), vault.cash(), "cash is the token balance");
        assertFalse(handler.doublePaid(), "a position was paid twice");
        _assertLedger();
    }

    function afterInvariant() public {
        _reach();
        handler.finishEverything();
        _assertLedger();
        assertFalse(handler.doublePaid(), "a position was paid twice");
        assertEq(vault.reserved(), 0, "nothing reserved");
        assertEq(vault.escrowed(), 0, "nothing escrowed");
        assertEq(vault.atStake(), 0, "nothing at stake");
        assertEq(vault.openRisk(), 0, "no open risk");
        uint256 claimables =
            vault.claimable(alice) + vault.claimable(bob) + vault.claimable(carol) + vault.claimable(house);
        assertEq(vault.owed(), claimables, "only claimable balances are owed");
        assertEq(vault.nav() + claimables, vault.cash(), "the rest is the house's");
    }

    /// @dev What the random calls reached before the clean-up, totalled across every run so far and printed with
    /// -vv after the last one: proof that the run exercises each path rather than passing on refused calls. Each run
    /// starts from a fresh state, so the totals live in this process's environment.
    function _reach() internal {
        _total("entered", handler.seen(RoundBook.Entered.selector));
        _total("requested", handler.seen(RoundBook.EntryRequested.selector));
        _total("filled", handler.seen(RoundBook.EntryFilled.selector));
        _total("partly_filled", handler.partialFills());
        _total("not_filled", handler.seen(RoundBook.NotFilled.selector));
        _total("expired", handler.seen(RoundBook.RequestExpired.selector));
        _total("sold_back", handler.seen(RoundBook.SoldBack.selector));
        _total("settled", handler.seen(RoundBook.RoundSettled.selector));
        _total("house_fees", handler.houseFees());
        _total("voided", handler.seen(RoundBook.RoundVoided.selector));
        _total("paid_or_refunded", handler.seen(RoundBook.PositionPaid.selector));
        _total("paid_in_pieces", handler.paidInPieces());
        _total("made_claimable", handler.claimablesMade());
        _total("swept", handler.seen(RoundBook.Swept.selector));
        _total("spread_set", handler.seen(RoundBook.SpreadSet.selector));
        _total("skew_set", handler.seen(RoundBook.SkewSet.selector));
        _total("house_holds", handler.houseHolds());
    }

    function _total(string memory name, uint256 n) internal {
        string memory key = string.concat("KAKEHIKI_REACH_", name);
        uint256 total = vm.envOr(key, uint256(0)) + n;
        vm.setEnv(key, vm.toString(total));
        console2.log(name, total);
    }

    /// @dev Recomputes the vault's ledger from the book: reserved, at stake and open risk from open rounds;
    /// escrowed from pending requests; owed from unpaid winners and refunds plus claimable balances.
    function _assertLedger() internal view {
        uint256 reserved;
        int256 atStake;
        uint256 openRisk;
        for (uint32 idx = 1; idx <= book.roundCount(); ++idx) {
            RoundBook.Round memory r = book.rounds(idx);
            if (r.status != RoundBook.RoundStatus.Open) continue;
            uint256 up = uint256(r.payUp) + r.pendUp;
            uint256 down = uint256(r.payDown) + r.pendDown;
            uint256 res = up > down ? up : down;
            if (r.openStake > res) res = r.openStake;
            int256 net = int256(uint256(r.stakesIn)) - int256(uint256(r.paidOut));
            reserved += res;
            atStake += net;
            if (int256(res) > net) openRisk += uint256(int256(res) - net);
        }
        uint256 escrowed;
        for (uint64 id = 1; id <= book.requestCount(); ++id) {
            RoundBook.EntryRequest memory q = book.requests(id);
            if (q.status == RoundBook.RequestStatus.Pending) escrowed += q.stake;
        }
        uint256 owed = vault.claimable(alice) + vault.claimable(bob) + vault.claimable(carol) + vault.claimable(house);
        for (uint64 id = 1; id <= book.positionCount(); ++id) {
            RoundBook.Position memory p = book.positions(id);
            if (p.status != RoundBook.PositionStatus.Open) continue;
            RoundBook.Round memory r = book.rounds(p.round);
            if (r.status == RoundBook.RoundStatus.Voided) owed += p.stake;
            else if (r.status == RoundBook.RoundStatus.Settled && p.up == r.upWon) owed += p.payout;
        }
        assertEq(vault.reserved(), reserved, "reserved = the book's open rounds");
        assertEq(vault.atStake(), atStake, "at stake = the book's open rounds");
        assertEq(vault.openRisk(), openRisk, "open risk = the book's open rounds");
        assertEq(vault.escrowed(), escrowed, "escrowed = pending requests");
        assertEq(vault.owed(), owed, "owed = unpaid winners and refunds + claimables");
    }
}
