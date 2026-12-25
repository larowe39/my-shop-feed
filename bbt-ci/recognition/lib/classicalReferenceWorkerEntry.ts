// Dedicated module worker entry. Intentionally not imported by the app.
// All work is deterministic local computation; no fetch, storage or APIs.
import {runClassicalWorkerRequest} from "./classicalReferenceWorkerProtocol.ts";
const port=globalThis as unknown as {addEventListener:(type:"message",listener:(event:{data:unknown})=>void)=>void;postMessage:(message:unknown)=>void};
let used=false;
port.addEventListener("message",event=>{
 if(used)return;used=true;
 port.postMessage(runClassicalWorkerRequest(event.data));
});
