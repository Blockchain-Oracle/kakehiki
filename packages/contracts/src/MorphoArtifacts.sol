// SPDX-License-Identifier: GPL-2.0-or-later
pragma solidity 0.8.19;

// Morpho Blue v1.0.0 and its AdaptiveCurveIrm v1.1.0, deployed unchanged. They need solc 0.8.19 exactly,
// so they can't be imported next to our 0.8.35 code; importing them here makes Foundry build their
// artifacts, which `script/DeployMorphoMarket.s.sol` deploys by name.
// Licences: Morpho Blue v1.0.0 is BUSL-1.1 whose Change Date ("the earlier of 2026-01-01 …") has passed,
// so it is GPL-2.0-or-later (lib/morpho-blue/LICENSE); morpho-blue-irm is MIT.
import {Morpho} from "morpho-blue/Morpho.sol";
import {AdaptiveCurveIrm} from "morpho-blue-irm/adaptive-curve-irm/AdaptiveCurveIrm.sol";
