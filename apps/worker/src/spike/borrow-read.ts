/** Reads the testnet borrow market, one owner's position and guard, and its history, as the app and worker do. */
import { positionHistory, readBorrowMarket, readBorrowPosition, readGuard } from "@kakehiki/hedera";
import type { Hex } from "viem";

const owner = (process.argv[2] ?? "0xeB10c636a090D8ABD41607FeAc2A071DA48b39a4") as Hex;
console.log(await readBorrowMarket("testnet"));
console.log(await readBorrowPosition("testnet", owner));
console.log(await readGuard("testnet", owner));
console.log((await positionHistory("testnet", owner)).slice(0, 5));
