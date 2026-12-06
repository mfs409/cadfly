// The language-model engine (WebLLM), built as a file of its own and loaded only when it is
// needed, so that nobody else downloads it.  It puts the library on `WebLLM`.
import * as webllm from "@mlc-ai/web-llm";

(globalThis as unknown as { WebLLM: typeof webllm }).WebLLM = webllm;
