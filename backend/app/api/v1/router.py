from fastapi import APIRouter

from app.api.v1 import bills, demo, me, share, split

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(me.router)
api_router.include_router(bills.router)
api_router.include_router(share.router)
api_router.include_router(split.router)
api_router.include_router(demo.router)
