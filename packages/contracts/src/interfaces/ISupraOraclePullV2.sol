// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

/// @notice Supra's DORA v2 pull contract (docs.supra.com, pull oracle). `verifyOracleProofV2` checks the committee
/// signature on each root (or finds the root among the last 1,000 it verified) and every feed's Merkle path. It
/// returns its own newest stored value per pair, not the proof's, so callers decode the proof themselves (D24,
/// spike.md #1).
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

/// @notice The layout of a DORA v2 proof, re-declared so a contract can read a proof's own values after Supra's
/// pull contract has verified every feed in it. Matched against Supra's implementation `0x963eba88…5660`.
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
