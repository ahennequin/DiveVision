import os

# Tests must never report to a real project, whatever a local `.env` says
# (`load_dotenv` does not override variables that are already set).
os.environ["SENTRY_DSN"] = ""
