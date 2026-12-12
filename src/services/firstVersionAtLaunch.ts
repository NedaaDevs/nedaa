import { recordFirstVersion } from "@/services/firstVersion";

// index.js imports this first: no store persisting a prior key runs before.
void recordFirstVersion();
