// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @notice Throwaway contract for the S00 spike (context/acceptance/S00.md): measures the gas of a USDC pull,
/// a three-pair Supra price record, a payout batch, claim and refund, and reads the Hedera Token Service
/// response codes when a transfer fails. Testnet only; the real contracts are written in S01.

interface IHederaTokenServiceLite {
    function associateToken(address account, address token) external returns (int64 responseCode);
    function transferToken(address token, address sender, address recipient, int64 amount)
        external
        returns (int64 responseCode);
}

interface IERC20Lite {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

interface ISupraOraclePullV2 {
    struct PriceInfo {
        uint256[] pairs;
        uint256[] prices;
        uint256[] timestamp;
        uint256[] decimal;
        uint256[] round;
    }

    function verifyOracleProofV2(bytes calldata bytesProof) external returns (PriceInfo memory);
}

/// @notice The layout of a Supra DORA v2 proof, re-declared so the contract can read a proof's own values
/// after Supra's pull contract has verified every feed in it (signature on the root, Merkle path per feed).
struct DoraFeed {
    uint32 pair;
    uint128 price;
    uint64 timestamp;
    uint16 decimals;
    uint64 round;
}

struct DoraCommitteeData {
    DoraFeed[] feeds;
    bytes32[] merkleProof;
    bool[] flags;
}

struct DoraCommittee {
    uint64 committeeId;
    bytes32 root;
    uint256[2] sigs;
    DoraCommitteeData data;
}

struct DoraProof {
    DoraCommittee[] committees;
}

contract SpikeBook {
    address internal constant HTS = address(0x167);
    int64 internal constant HTS_SUCCESS = 22;
    int64 internal constant CALL_FAILED = -1;

    IERC20Lite public immutable usdc;
    ISupraOraclePullV2 public immutable supra;

    bool public constructorAssociateCallOk;
    int64 public constructorAssociateCode;

    mapping(address account => uint256 amount) public stake;
    mapping(address account => uint256 amount) public claimable;
    mapping(uint256 pair => uint256 price) public price;
    mapping(uint256 pair => uint256 timestampMs) public priceTimeMs;

    event Associated(bool callOk, int64 code);
    event Entered(address indexed account, uint256 amount);
    event PriceRecorded(uint256 indexed pair, uint256 price, uint256 timestampMs, uint256 round);
    event OwnPriceRecorded(uint256 indexed pair, uint256 price, uint256 timestampMs, uint256 round);
    event Paid(address indexed account, uint256 amount);
    event PayFailed(address indexed account, uint256 amount, int64 code, bytes reason);

    constructor(IERC20Lite usdc_, ISupraOraclePullV2 supra_) {
        usdc = usdc_;
        supra = supra_;
        (bool callOk, int64 code) = _associate();
        constructorAssociateCallOk = callOk;
        constructorAssociateCode = code;
    }

    /// @notice Second chance to associate, in case association from the constructor is refused.
    function associateNow() external returns (bool callOk, int64 code) {
        return _associate();
    }

    function enter(uint256 amount) external {
        require(usdc.transferFrom(msg.sender, address(this), amount), "pull failed");
        stake[msg.sender] += amount;
        emit Entered(msg.sender, amount);
    }

    function recordPrice(bytes calldata proof) external {
        ISupraOraclePullV2.PriceInfo memory info = supra.verifyOracleProofV2(proof);
        for (uint256 i; i < info.pairs.length; ++i) {
            uint256 pair = info.pairs[i];
            price[pair] = info.prices[i];
            priceTimeMs[pair] = info.timestamp[i];
            emit PriceRecorded(pair, info.prices[i], info.timestamp[i], info.round[i]);
        }
    }

    /// @notice Verifies through Supra, then reads the proof's own feeds. Supra returns its stored value when that is
    /// newer than the proof, but it still verifies every feed in the proof, so the proof's own values are proven.
    function recordProofOwn(bytes calldata proof) external {
        supra.verifyOracleProofV2(proof);
        DoraProof memory bundle = abi.decode(proof, (DoraProof));
        for (uint256 c; c < bundle.committees.length; ++c) {
            DoraFeed[] memory feeds = bundle.committees[c].data.feeds;
            for (uint256 f; f < feeds.length; ++f) {
                price[feeds[f].pair] = feeds[f].price;
                priceTimeMs[feeds[f].pair] = feeds[f].timestamp;
                emit OwnPriceRecorded(feeds[f].pair, feeds[f].price, feeds[f].timestamp, feeds[f].round);
            }
        }
    }

    /// @notice Pays through the token's ERC-20 facade. A failed transfer becomes claimable; the batch never reverts.
    function payout(address[] calldata to, uint256[] calldata amounts) external {
        for (uint256 i; i < to.length; ++i) {
            try usdc.transfer(to[i], amounts[i]) returns (bool ok) {
                if (ok) emit Paid(to[i], amounts[i]);
                else _owe(to[i], amounts[i], 0, "");
            } catch (bytes memory reason) {
                _owe(to[i], amounts[i], CALL_FAILED, reason);
            }
        }
    }

    /// @notice Pays through the HTS system contract, which answers with a response code instead of reverting.
    function payoutHts(address[] calldata to, uint256[] calldata amounts) external {
        for (uint256 i; i < to.length; ++i) {
            (bool callOk, bytes memory ret) = HTS.call(
                abi.encodeCall(
                    IHederaTokenServiceLite.transferToken,
                    (address(usdc), address(this), to[i], int64(uint64(amounts[i])))
                )
            );
            int64 code = callOk && ret.length >= 32 ? abi.decode(ret, (int64)) : CALL_FAILED;
            if (code == HTS_SUCCESS) emit Paid(to[i], amounts[i]);
            else _owe(to[i], amounts[i], code, callOk ? bytes("") : ret);
        }
    }

    function claim() external {
        uint256 amount = claimable[msg.sender];
        claimable[msg.sender] = 0;
        require(usdc.transfer(msg.sender, amount), "claim failed");
        emit Paid(msg.sender, amount);
    }

    /// @notice The void path: hands a stake back.
    function refund() external {
        uint256 amount = stake[msg.sender];
        stake[msg.sender] = 0;
        require(usdc.transfer(msg.sender, amount), "refund failed");
        emit Paid(msg.sender, amount);
    }

    function _associate() internal returns (bool callOk, int64 code) {
        bytes memory ret;
        (callOk, ret) =
            HTS.call(abi.encodeCall(IHederaTokenServiceLite.associateToken, (address(this), address(usdc))));
        code = callOk && ret.length >= 32 ? abi.decode(ret, (int64)) : CALL_FAILED;
        emit Associated(callOk, code);
    }

    function _owe(address account, uint256 amount, int64 code, bytes memory reason) internal {
        claimable[account] += amount;
        emit PayFailed(account, amount, code, reason);
    }
}

/// @notice A contract that never associates with any token: the payout tests send USDC here to force a failure.
contract SpikeSink {
    function ping() external pure returns (uint256) {
        return 1;
    }
}
