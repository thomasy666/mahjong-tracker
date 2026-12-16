"""House rules: what each kind of hand is worth and who pays.

There are several named sets of rules, one of which is in use. Every device
shares them, so they live in the settings table as one JSON value. Recorded
rounds store plain scores, so changing the rules never alters them.

A hand keeps one name across all sets, also after the sets that had it are
deleted, so past rounds can still be named.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from sqlalchemy.orm import Session

from .. import live, models, schemas
from ..database import get_db

router = APIRouter(prefix="/api/rules", tags=["rules"])

_KEY = "rule_sets"
# Where the only set of rules was kept before there could be several.
_OLD_KEY = "house_rules"
_MAX_SETS = 20
_STARTING_IDS = {"standard", "sichuan", "simple"}


def _hand(id: str, points: int, **options) -> schemas.HandRule:
    return schemas.HandRule(id=id, points=points, **options)


def _starting_sets(standard: schemas.HouseRules) -> list[schemas.RuleSet]:
    # Sichuan "bloody battle": every feature doubles, up to four times.
    sichuan = schemas.HouseRules(self_drawn=0, max_points=16, hands=[
        _hand("triplets", 1, doubles=True),
        _hand("flush", 2, doubles=True),
        _hand("sevenPairs", 2, doubles=True),
        _hand("kong", 1, doubles=True, repeats=True),
        _hand("kongWin", 1, doubles=True),
    ])
    return [
        schemas.RuleSet(id="standard", rules=standard),
        schemas.RuleSet(id="sichuan", rules=sichuan),
        schemas.RuleSet(id="simple", rules=schemas.HouseRules(self_drawn=0, hands=[])),
    ]


def _read(db: Session, key: str, schema):
    setting = db.query(models.Setting).filter(models.Setting.key == key).first()
    if not setting:
        return None
    try:
        return schema.model_validate_json(setting.value)
    except ValidationError:
        return None  # Unreadable rules must not block scoring; use the defaults.


def _library(db: Session) -> schemas.RuleLibrary:
    library = _read(db, _KEY, schemas.RuleLibrary)
    if library and any(s.id == library.active for s in library.sets):
        return library
    old = _read(db, _OLD_KEY, schemas.HouseRules) or schemas.HouseRules()
    names = {h.id: h.translations for h in old.hands if h.translations}
    return schemas.RuleLibrary(active="standard", sets=_starting_sets(old), names=names)


def _named(rules: schemas.HouseRules, names: dict) -> schemas.HouseRules:
    hands = [h.model_copy(update={"translations": dict(names.get(h.id, {}))}) for h in rules.hands]
    return rules.model_copy(update={"hands": hands})


def _shown(library: schemas.RuleLibrary) -> schemas.RuleLibrary:
    sets = [s.model_copy(update={"rules": _named(s.rules, library.names)}) for s in library.sets]
    return library.model_copy(update={"sets": sets})


def _take_names(library: schemas.RuleLibrary, rules: schemas.HouseRules) -> None:
    """Saved rules say what their hands are called from now on."""
    for h in rules.hands:
        names = {language: name for language, name in h.translations.items() if name}
        if names:
            library.names[h.id] = names
        else:
            library.names.pop(h.id, None)


def _store(db: Session, library: schemas.RuleLibrary) -> None:
    db.merge(models.Setting(key=_KEY, value=library.model_dump_json()))
    db.commit()


def _find(library: schemas.RuleLibrary, set_id: str) -> schemas.RuleSet:
    for rule_set in library.sets:
        if rule_set.id == set_id:
            return rule_set
    raise HTTPException(404, "No such rule set")


def hand_names(db: Session) -> dict:
    return _library(db).names


@router.get("", response_model=schemas.HouseRules)
def get_rules(db: Session = Depends(get_db)):
    """The rules in use."""
    library = _library(db)
    return _named(_find(library, library.active).rules, library.names)


@router.put("", response_model=schemas.HouseRules)
def save_rules(rules: schemas.HouseRules, db: Session = Depends(get_db)):
    library = _library(db)
    _find(library, library.active).rules = rules
    _take_names(library, rules)
    _store(db, library)
    live.notify("rules")
    return get_rules(db)


@router.get("/sets", response_model=schemas.RuleLibrary)
def read_sets(db: Session = Depends(get_db)):
    return _shown(_library(db))


@router.put("/sets/{set_id}", response_model=schemas.RuleLibrary)
def save_set(set_id: str, data: schemas.RuleSetUpdate, db: Session = Depends(get_db)):
    """Change a set, or add it if there is none with this id."""
    library = _library(db)
    try:
        new = schemas.RuleSet(id=set_id, name=data.name, rules=data.rules)
    except ValidationError:
        raise HTTPException(422, "Not a usable id for a rule set")
    if not new.name and set_id not in _STARTING_IDS:
        raise HTTPException(422, "Give the rule set a name")
    existing = [s.id for s in library.sets]
    if set_id in existing:
        library.sets[existing.index(set_id)] = new
    elif len(library.sets) >= _MAX_SETS:
        raise HTTPException(422, f"At most {_MAX_SETS} rule sets")
    else:
        library.sets.append(new)
    _take_names(library, data.rules)
    _store(db, library)
    live.notify("rules")
    return _shown(library)


@router.delete("/sets/{set_id}", response_model=schemas.RuleLibrary)
def delete_set(set_id: str, db: Session = Depends(get_db)):
    library = _library(db)
    rule_set = _find(library, set_id)
    if set_id == library.active:
        raise HTTPException(409, "This rule set is in use. Use another one first.")
    library.sets.remove(rule_set)
    _store(db, library)
    live.notify("rules")
    return _shown(library)


@router.put("/active", response_model=schemas.RuleLibrary)
def use_set(choice: schemas.RuleSetChoice, db: Session = Depends(get_db)):
    library = _library(db)
    _find(library, choice.id)
    library.active = choice.id
    _store(db, library)
    live.notify("rules")
    return _shown(library)
