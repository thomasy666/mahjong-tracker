"""House rules: what each kind of hand is worth and who pays.

Shared by every device, so they live in the settings table as one JSON value.
Recorded rounds store plain scores, so changing the rules never alters them.
"""

from fastapi import APIRouter, Depends
from pydantic import ValidationError
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db

router = APIRouter(prefix="/api/rules", tags=["rules"])

_KEY = "house_rules"


def _setting(db: Session) -> models.Setting | None:
    return db.query(models.Setting).filter(models.Setting.key == _KEY).first()


@router.get("", response_model=schemas.HouseRules)
def get_rules(db: Session = Depends(get_db)):
    setting = _setting(db)
    if setting:
        try:
            return schemas.HouseRules.model_validate_json(setting.value)
        except ValidationError:
            pass  # Unreadable rules must not block scoring; use the defaults.
    return schemas.HouseRules()


@router.put("", response_model=schemas.HouseRules)
def save_rules(rules: schemas.HouseRules, db: Session = Depends(get_db)):
    db.merge(models.Setting(key=_KEY, value=rules.model_dump_json()))
    db.commit()
    return rules
