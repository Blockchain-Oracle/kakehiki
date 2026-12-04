#!/usr/bin/env bash
# S00 spike: the round's money paths on Hedera testnet, on a SpikeBook holding the stand-in dollar KSPD
# (SpikeDeploy.s.sol with SPIKE_TOKEN): a sized approve, entry (the USDC pull), payout batches of 1, 5, 10
# and 20 winners through the ERC-20 facade, a batch with two winners who can't be paid (an account that
# accepts no new token, and an account frozen for the token) through the facade and through the HTS
# system contract, then claim and refund. Each step prints status, gas used, failures and the hash.
#
# Usage, from packages/contracts, with the testnet env loaded:
#   spike/round-money.sh <book> <borrower key file from morpho-flow.sh> <closed account EVM address>
# FROM_CLAIM=1 reruns only the claim and refund.
# Freezing needs the token's freeze key, so it runs through apps/worker/src/spike/token-admin.ts.
set -euo pipefail

RPC=https://testnet.hashio.io/api
KSPD=0x0000000000000000000000000000000000b30db6
KSPD_ID=0.0.11734454
# Hashio refuses a transaction unless the sender holds gas limit × gas price up front (6M gas ≈ 23 HBAR),
# so batches get a high limit and single-account steps a tight one.
GAS=6000000
GAS_TIGHT=1000000
PAY_FAILED=$(cast keccak "PayFailed(address,uint256,int64,bytes)")

BOOK=${1:?usage: round-money.sh <book> <second key file> <closed account>}
B_KEY=$(<"${2:?second key file}")
CLOSED=${3:?closed account EVM address}
: "${HEDERA_TESTNET_OPERATOR_KEY:?load the testnet env first}"
ME_KEY=$HEDERA_TESTNET_OPERATOR_KEY
ME=$(cast wallet address --private-key "$ME_KEY")
B=$(cast wallet address --private-key "$B_KEY")
B_ID=$(curl -s "https://testnet.mirrornode.hedera.com/api/v1/accounts/$B" | jq -r .account)
SINK=0xb7c6cEd8E028a0c42Bb8f1BDe407777aC61b3657
WORKER_DIR=$(cd "$(dirname "$0")/../../../apps/worker" && pwd)

step() { # label, signer key, cast send args...
  local label=$1 key=$2
  shift 2
  local out failures
  out=$(cast send --rpc-url "$RPC" --private-key "$key" --gas-limit "${STEP_GAS:-$GAS}" --json "$@")
  failures=$(jq -r --arg t "$PAY_FAILED" '[.logs[] | select(.topics[0] == $t) | .data] | .[]' <<<"$out" |
    while read -r data; do cast abi-decode "f()(uint256,int64,bytes)" "$data" | sed -n 2p; done | paste -sd, -)
  printf '%-40s status %s · gas used %d · %s%s\n' "$label" \
    "$(jq -r .status <<<"$out")" "$(jq -r .gasUsed <<<"$out")" "$(jq -r .transactionHash <<<"$out")" \
    "${failures:+ · failed codes [$failures]}"
}

repeat() { # address, count -> "[a,a,...]"
  local list=() i
  for ((i = 0; i < $2; i++)); do list+=("$1"); done
  local IFS=,
  echo "[${list[*]}]"
}

if [[ ${FROM_CLAIM:-} != 1 ]]; then
echo "book $BOOK · signer $ME · second $B ($B_ID) · closed $CLOSED · sink $SINK"
step "approve book 1,000 (sized allowance)" "$ME_KEY" "$KSPD" "approve(address,uint256)" "$BOOK" 1000000000
step "enter 10 (book's first pull)" "$ME_KEY" "$BOOK" "enter(uint256)" 10000000
step "enter 10 (again)" "$ME_KEY" "$BOOK" "enter(uint256)" 10000000
step "fund book 100 (facade transfer)" "$ME_KEY" "$KSPD" "transfer(address,uint256)" "$BOOK" 100000000
step "payout 1 winner" "$ME_KEY" "$BOOK" "payout(address[],uint256[])" "[$ME]" "[100000]"
step "payout 5 winners" "$ME_KEY" "$BOOK" "payout(address[],uint256[])" "[$ME,$B,$SINK,$ME,$B]" "$(repeat 100000 5)"
step "payout 10 winners" "$ME_KEY" "$BOOK" "payout(address[],uint256[])" "$(repeat "$ME" 5 | sed 's/]$//'),$(repeat "$B" 5 | sed 's/^\[//')" "$(repeat 100000 10)"
step "payout 20 winners" "$ME_KEY" "$BOOK" "payout(address[],uint256[])" "$(repeat "$ME" 10 | sed 's/]$//'),$(repeat "$B" 10 | sed 's/^\[//')" "$(repeat 100000 20)"
step "payoutHts 10 winners" "$ME_KEY" "$BOOK" "payoutHts(address[],uint256[])" "$(repeat "$ME" 5 | sed 's/]$//'),$(repeat "$B" 5 | sed 's/^\[//')" "$(repeat 100000 10)"

(cd "$WORKER_DIR" && pnpm exec tsx src/spike/token-admin.ts freeze "$KSPD_ID" "$B_ID")
step "payout: ok, closed, frozen, ok" "$ME_KEY" "$BOOK" "payout(address[],uint256[])" "[$ME,$CLOSED,$B,$SINK]" "[100000,200000,300000,100000]"
step "payoutHts: ok, closed, frozen, ok" "$ME_KEY" "$BOOK" "payoutHts(address[],uint256[])" "[$ME,$CLOSED,$B,$SINK]" "[100000,200000,300000,100000]"
echo "claimable: closed $(cast call --rpc-url "$RPC" "$BOOK" "claimable(address)(uint256)" "$CLOSED") · frozen $(cast call --rpc-url "$RPC" "$BOOK" "claimable(address)(uint256)" "$B")"
(cd "$WORKER_DIR" && pnpm exec tsx src/spike/token-admin.ts unfreeze "$KSPD_ID" "$B_ID")
fi
STEP_GAS=$GAS_TIGHT step "claim (unfrozen account)" "$B_KEY" "$BOOK" "claim()"
STEP_GAS=$GAS_TIGHT step "refund stake 20 (void)" "$ME_KEY" "$BOOK" "refund()"
echo "book KSPD left: $(cast call --rpc-url "$RPC" "$KSPD" "balanceOf(address)(uint256)" "$BOOK")"
