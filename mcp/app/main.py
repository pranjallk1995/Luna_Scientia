"""Compose and run Luna Scientia's MCP and HTTP server."""

from app.core.config import AppConfig
from app.data.database import Database
from app.data.drafts import DraftRepository
from app.data.files import FileRepository
from app.data.notes import NoteRepository
from app.data.repositories import EntryRepository
from app.integrations.embeddings import OllamaEmbedder
from app.integrations.local_images import LocalDrawings, LocalImageModel
from app.integrations.visia import VisiaImages
from app.integrations.web import PublicWeb
from app.services.application import ScientiaService, Indexer
from app.services.authoring import AuthoringService
from app.services.drawings import EntryDrawings
from app.services.files import FileService
from app.services.notes import NoteService
from app.services.workflow import EntryWorkflow
from app.transport.branding import ServerBranding
from app.transport.drawings import ScientiaDrawings
from app.transport.files import FilesHTTPRoutes, FilesMCPTools
from app.transport.http_routes import ScientiaHTTPRoutes
from app.transport.luna_mcp import LunaMCP
from app.transport.mcp_tools import INSTRUCTIONS, ScientiaMCPTools
from app.transport.notes import NotesHTTPRoutes


def build(config: AppConfig, database: Database, embedder: OllamaEmbedder) -> tuple[LunaMCP, Indexer]:
    service = ScientiaService(
        EntryRepository(database), embedder, VisiaImages(config.visia_api_url, config.visia_companion_token))
    authoring = AuthoringService(service, DraftRepository(database), EntryWorkflow(PublicWeb()))
    branding = ServerBranding(config.mcp_public_url)
    mcp = LunaMCP(
        "Luna Scientia", app="scientia", public_url=config.mcp_public_url, api_token=config.api_token,
        remove_user=database.tenants.remove, instructions=INSTRUCTIONS, host=config.host, port=config.port,
        stateless_http=True, json_response=True, icons=branding.mcp_icons(),
    )
    ScientiaMCPTools(mcp, service, authoring)
    ScientiaHTTPRoutes(mcp, service, authoring, branding)
    NotesHTTPRoutes(mcp, NoteService(NoteRepository(database)))
    files = FileService(FileRepository(database), service)
    FilesHTTPRoutes(mcp, files)
    FilesMCPTools(mcp, files)
    ScientiaDrawings(mcp, EntryDrawings(service, LocalDrawings(LocalImageModel(getattr(config, "imagegen_url", "")))))
    return mcp, Indexer(service, database.tenants.users)


def main() -> None:
    config = AppConfig.from_env()
    database = Database(config.database_url)
    database.open()
    mcp, indexer = build(config, database, OllamaEmbedder(config.ollama_url, config.embedding_model))
    indexer.start()
    try:
        mcp.run(transport="streamable-http")
    finally:
        database.close()


if __name__ == "__main__":
    main()
