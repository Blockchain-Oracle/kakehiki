// SPDX-License-Identifier: MIT
pragma solidity 0.8.35;

import {Script, console} from "forge-std/Script.sol";
import {Id, IMorpho, MarketParams} from "morpho-blue/interfaces/IMorpho.sol";
import {IOracle} from "morpho-blue/interfaces/IOracle.sol";
import {MarketParamsLib} from "morpho-blue/libraries/MarketParamsLib.sol";

/// @notice Throwaway S00 spike oracle: a price the deployer sets, so a liquidation can be forced on testnet.
/// The product market uses HbarUsdOracle (Chainlink); this one exists only to measure Morpho's liquidate.
contract SpikeOracle is IOracle {
    address public immutable owner;
    uint256 public price;

    constructor(uint256 price_) {
        owner = msg.sender;
        price = price_;
    }

    function setPrice(uint256 price_) external {
        require(msg.sender == owner, "owner only");
        price = price_;
    }
}

/// @notice Creates a spike market on the testnet Morpho from the S00 deploy (context/10-build/spike.md #13):
/// loan = the stand-in dollar token KSPD, collateral = WHBAR, the same IRM and LLTV as the product market,
/// priced by SpikeOracle starting at the live Chainlink price that HbarUsdOracle reads.
/// Run from packages/contracts:
///   FOUNDRY_PROFILE=spike forge script spike/SpikeMorphoMarket.s.sol --tc SpikeMorphoMarket --rpc-url hedera_testnet --broadcast --slow
contract SpikeMorphoMarket is Script {
    using MarketParamsLib for MarketParams;

    IMorpho internal constant MORPHO = IMorpho(0x1F8c41dBFE47D729521045058F983F85Eb17A547);
    address internal constant IRM = 0xc7F068D3b1c2D9c07059F4d9830732cD0cD154bD;
    IOracle internal constant PRODUCT_ORACLE = IOracle(0xe02E2D9b10A6ABAF66cD2cA0AE507a053794e81d);
    address internal constant KSPD = 0x0000000000000000000000000000000000b30db6; // 0.0.11734454
    address internal constant WHBAR = 0x0000000000000000000000000000000000003aD2; // 0.0.15058
    uint256 internal constant LLTV = 0.77e18;

    function run() external returns (SpikeOracle oracle, Id id) {
        uint256 livePrice = PRODUCT_ORACLE.price();
        vm.startBroadcast(vm.envUint("HEDERA_TESTNET_OPERATOR_KEY"));
        oracle = new SpikeOracle(livePrice);
        MarketParams memory params =
            MarketParams({loanToken: KSPD, collateralToken: WHBAR, oracle: address(oracle), irm: IRM, lltv: LLTV});
        MORPHO.createMarket(params);
        vm.stopBroadcast();
        id = params.id();
        console.log("SpikeOracle", address(oracle));
        console.log("price", livePrice);
        console.logBytes32(Id.unwrap(id));
    }
}
