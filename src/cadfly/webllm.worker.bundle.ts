// The model runs in a Web Worker so that the page (and the 3D view) stays smooth while it thinks.
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

/** Answers the page's messages about the model, in this worker. */
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (event: MessageEvent) => handler.onmessage(event);
