from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from .. import schemas
from ..database import get_db
from ..security import check_admin_code, set_admin_code

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.post("/verify")
def verify_admin(data: schemas.AdminVerify, request: Request, db: Session = Depends(get_db)):
    check_admin_code(db, data.code, request)
    return {"ok": True}


@router.patch("/code")
def change_admin_code(data: schemas.AdminCodeChange, request: Request, db: Session = Depends(get_db)):
    check_admin_code(db, data.old_code, request)
    set_admin_code(db, data.new_code)
    db.commit()
    return {"ok": True}
