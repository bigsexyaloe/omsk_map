import secrets

from fastapi import Depends, HTTPException
from fastapi.security import HTTPBasic, HTTPBasicCredentials

import config

security = HTTPBasic()


def verify_password(credentials: HTTPBasicCredentials = Depends(security)):
    correct = secrets.compare_digest(
        credentials.password.encode("utf-8"),
        config.ADD_PASSWORD.encode("utf-8"),
    )
    if not correct:
        raise HTTPException(401, detail="Invalid password")
    return True
