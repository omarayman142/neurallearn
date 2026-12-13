# RAG-IS study workspace

Run `npm start` in this directory with Node.js 20 or later. Open
`http://127.0.0.1:3100`. No npm installation is required.

The browser files are in `public/html/` (page markup), `public/css/` (styles),
and `public/js/` (page behavior). `server.js` serves the page and API routes.

Source search reads the original `../data/processed/*.json` files at startup.
Set `RAG_DATA_DIR` to that directory when running this web folder separately.
Search matches words in the source titles and extracted passages. It displays
the original source names and PDF page ranges.

For the AI tutor and quiz, start the original Python service from the project
root, using an environment with the project requirements installed:

```powershell
python -m uvicorn backend.api:app --host 127.0.0.1 --port 8000
```

Set GEMINI_API_KEY in the Python project's local .env for the tutor and quiz.
Vector retrieval uses the Qdrant collection and retrieval models. Set the
RAG_RETRIEVAL_MODE environment variable to keyword to use the running Node
server's local source index instead. Keep the configuration
in the Python project's local environment. The browser never needs an API key.
Set `RAG_API_URL` if the local Python service uses a different port.
