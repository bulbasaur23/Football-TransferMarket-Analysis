"""The whole website from one address: the built pages and the backend. The host starts this one.

Run from the project folder, after building the pages:  python -m uvicorn backend.api.site:app
"""

from backend.api.main import create_app
from backend.make_package import PAGES

app = create_app(pages=PAGES)
