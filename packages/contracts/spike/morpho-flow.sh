#!/usr/bin/env bash
# S00 spike: the lending paths of Morpho Blue on Hedera testnet, on the spike market from
# SpikeMorphoMarket.s.sol (loan = stand-in dollar KSPD 0.0.11734454, collateral = WHBAR, SpikeOracle).
# A throwaway borrower is lazy-created from an EVM address; our signer lends, tops up the borrower's
# collateral and repays part of its debt on its behalf (the Liquidation guardian's two actions), then the
# oracle price drops and our signer liquidates. Each step prints status, gas used and the transaction hash.
#
# Usage, from packages/contracts, with the testnet env loaded:
#   spike/morpho-flow.sh <file for the throwaway borrower key>
# The key file is written once (mode 600) and reused on a rerun; keys are never printed.
set -euo pipefail

RPC=https://testnet.hashio.io/api
MORPHO=0x1F8c41dBFE47D729521045058F983F85Eb17A547
IRM=0xc7F068D3b1c2D9c07059F4d9830732cD0cD154bD
ORACLE=0xdF19D1D0347F45E51581A41a931315abbF1628b6
KSPD=0x0000000000000000000000000000000000b30db6
WHBAR=0x0000000000000000000000000000000000003aD2
LLTV=770000000000000000
MP="($KSPD,$WHBAR,$ORACLE,$IRM,$LLTV)"
MP_TYPE="(address,address,address,address,uint256)"
GAS=3000000

KEY_FILE=${1:?usage: morpho-flow.sh <borrower key file>}
: "${HEDERA_TESTNET_OPERATOR_KEY:?load the testnet env first}"
ME_KEY=$HEDERA_TESTNET_OPERATOR_KEY
ME=$(cast wallet address --private-key "$ME_KEY")

if [[ ! -s $KEY_FILE ]]; then
  (umask 077 && cast wallet new --json | jq -r '.data | if type=="array" then .[0] else . end | .private_key' >"$KEY_FILE")
fi
B_KEY=$(<"$KEY_FILE")
B=$(cast wallet address --private-key "$B_KEY")
echo "lender/guardian $ME · borrower $B"

step() { # label, signer key, cast send args...
  local label=$1 key=$2
  shift 2
  local out
  out=$(cast send --rpc-url "$RPC" --private-key "$key" --gas-limit "$GAS" --json "$@")
  printf '%-34s status %s · gas used %d · %s\n' "$label" \
    "$(jq -r .status <<<"$out")" "$(jq -r .gasUsed <<<"$out")" "$(jq -r .transactionHash <<<"$out")"
}

position() {
  cast call --rpc-url "$RPC" "$MORPHO" "position(bytes32,address)(uint256,uint128,uint128)" "$ID" "$1" | tr '\n' ' '
}
ID=$(cast keccak "$(cast abi-encode "f($MP_TYPE)" "$MP")")

step "fund borrower 20 HBAR (lazy-create)" "$ME_KEY" "$B" --value 20ether
step "KSPD approve Morpho 10,000" "$ME_KEY" "$KSPD" "approve(address,uint256)" "$MORPHO" 10000000000
step "supply 1,000 KSPD (first KSPD in)" "$ME_KEY" "$MORPHO" "supply($MP_TYPE,uint256,uint256,address,bytes)" "$MP" 1000000000 0 "$ME" 0x
step "supply 100 KSPD (again)" "$ME_KEY" "$MORPHO" "supply($MP_TYPE,uint256,uint256,address,bytes)" "$MP" 100000000 0 "$ME" 0x
step "WHBAR approve Morpho 50" "$ME_KEY" "$WHBAR" "approve(address,uint256)" "$MORPHO" 5000000000
step "supplyCollateral 50 WHBAR for B" "$ME_KEY" "$MORPHO" "supplyCollateral($MP_TYPE,uint256,address,bytes)" "$MP" 5000000000 "$B" 0x
step "B borrows 1.5 KSPD (B's first tx)" "$B_KEY" "$MORPHO" "borrow($MP_TYPE,uint256,uint256,address,address)" "$MP" 1500000 0 "$B" "$B"
step "B borrows 0.1 KSPD (again)" "$B_KEY" "$MORPHO" "borrow($MP_TYPE,uint256,uint256,address,address)" "$MP" 100000 0 "$B" "$B"
echo "B position (supplyShares borrowShares collateral): $(position "$B")"
step "repay 0.5 KSPD on behalf of B" "$ME_KEY" "$MORPHO" "repay($MP_TYPE,uint256,uint256,address,bytes)" "$MP" 500000 0 "$B" 0x
echo "B position after repay: $(position "$B")"
PRICE=$(cast call --rpc-url "$RPC" "$ORACLE" "price()(uint256)" | awk '{print $1}')
LOW=$(python3 -c "print($PRICE * 4 // 10)")
step "oracle price to 40%" "$ME_KEY" "$ORACLE" "setPrice(uint256)" "$LOW"
step "liquidate B: seize 20 WHBAR" "$ME_KEY" "$MORPHO" "liquidate($MP_TYPE,address,uint256,uint256,bytes)" "$MP" "$B" 2000000000 0 0x
echo "B position after liquidation: $(position "$B")"
