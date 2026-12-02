"""Uniform JSON errors."""
from flask_restful import abort


def fail(status: int, message: str, **extra):
    abort(status, message=message, **extra)
