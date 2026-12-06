// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {DoraProof, ISupraOraclePullV2} from "../../src/interfaces/ISupraOraclePullV2.sol";

/// @dev Supra's pull contract for tests: it accepts a proof whose committees it knows and returns what the proof
/// says. A proof from another network's committee is refused, as the real contract refuses a foreign signature.
contract MockSupra {
    mapping(uint64 committeeId => bool) public known;

    constructor(uint64 committeeId) {
        known[committeeId] = true;
    }

    function verifyOracleProofV2(bytes calldata bytesProof)
        external
        view
        returns (ISupraOraclePullV2.PriceInfo memory info)
    {
        DoraProof memory proof = abi.decode(bytesProof, (DoraProof));
        uint256 count;
        for (uint256 c; c < proof.committees.length; ++c) {
            require(known[proof.committees[c].committeeId], "unknown committee");
            count += proof.committees[c].data.feeds.length;
        }
        info.pairs = new uint256[](count);
        info.prices = new uint256[](count);
        info.timestamp = new uint256[](count);
        info.decimal = new uint256[](count);
        info.round = new uint256[](count);
        uint256 n;
        for (uint256 c; c < proof.committees.length; ++c) {
            for (uint256 f; f < proof.committees[c].data.feeds.length; ++f) {
                info.pairs[n] = proof.committees[c].data.feeds[f].pair;
                info.prices[n] = proof.committees[c].data.feeds[f].price;
                info.timestamp[n] = proof.committees[c].data.feeds[f].timestamp;
                info.decimal[n] = proof.committees[c].data.feeds[f].decimals;
                info.round[n] = proof.committees[c].data.feeds[f].round;
                ++n;
            }
        }
    }
}
