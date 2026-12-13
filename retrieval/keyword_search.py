"""Local keyword retrieval for machines without the vector runtime."""
import json
from urllib.parse import urlencode
from urllib.request import urlopen


def search(query: str, top_k: int = 5) -> list[dict]:
    url = "http://127.0.0.1:3100/api/search?" + urlencode({"q": query})
    with urlopen(url, timeout=5) as response:
        hits = json.load(response)["passages"]
    return [
        {
            "content": hit["content"],
            "source": hit["source"],
            "page_start": hit["pageStart"],
            "page_end": hit["pageEnd"],
            "retrieval_method": "keyword",
        }
        for hit in hits
        if hit["matchedTerms"] >= 1 and hit["matchedTerms"] * 2 >= hit["queryTerms"]
    ][:top_k]
