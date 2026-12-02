from flask import request
from flask_jwt_extended import jwt_required
from flask_restful import Resource

from app.services import evaluation_service as svc


class EvaluationRun(Resource):
    """Runs the SIMULATED-feedback protocol (synchronous; keep parameters small via the API)."""
    method_decorators = [jwt_required()]

    def post(self):
        return svc.run(request.get_json(silent=True) or {}), 201


class EvaluationResults(Resource):
    method_decorators = [jwt_required()]

    def get(self):
        return svc.get(request.args.get("run"))
