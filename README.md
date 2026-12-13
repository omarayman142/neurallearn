# NeuralLearn

NeuralLearn is an academic study assistant with local source search, cited AI tutor responses, and quizzes from notes.

- `web/` is the current Node.js interface, with separate HTML, CSS, and JavaScript folders.
- `backend/` provides the Python API. `frontend/` contains the earlier Next.js interface for reference.

## Run locally

Install Node.js 20 or later and Python. From the project root in PowerShell:

```powershell
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set your own `GEMINI_API_KEY` in `.env` to enable the tutor and quiz. To enable source search, put your authorized PDFs in `data/raw/` and run `python -m ingestion.pdf_pipeline`, or place already processed JSON files in `data/processed/`. The repository contains source code. Books, generated data, and private settings stay local.

Run the API and web server from separate PowerShell windows at the project root:

```powershell
python -m uvicorn backend.api:app --host 127.0.0.1 --port 8000
```

```powershell
npm --prefix web start
```

Open http://127.0.0.1:3100/. The keyword retrieval mode uses the Node.js source index. The optional vector mode requires Qdrant and local embedding models. The tutor sends the excerpts used in an answer to Gemini.
