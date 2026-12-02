from flask import Blueprint
from flask_restful import Api

from . import auth, categories, dashboard, descriptors, evaluation, images, search


def build_blueprint() -> Blueprint:
    bp = Blueprint("api", __name__, url_prefix="/api")
    api = Api(bp, catch_all_404s=False)
    api.add_resource(auth.Register, "/auth/register")
    api.add_resource(auth.Login, "/auth/login")
    api.add_resource(auth.Me, "/auth/me")
    api.add_resource(auth.ForgotPassword, "/auth/forgot-password")
    api.add_resource(auth.ResetPassword, "/auth/reset-password")
    api.add_resource(images.ImageList, "/images")
    api.add_resource(images.ImageUpload, "/images/upload")
    api.add_resource(images.ImageBulk, "/images/bulk")
    api.add_resource(images.ImageDetail, "/images/<int:image_id>")
    api.add_resource(images.ImageFile, "/images/<int:image_id>/file")
    api.add_resource(images.ImageDownload, "/images/<int:image_id>/download")
    api.add_resource(images.ImageBulkDownload, "/images/bulk/download")
    api.add_resource(images.ImageCategories, "/images/<int:image_id>/categories")
    api.add_resource(images.ImageTransform, "/images/<int:image_id>/transform")
    api.add_resource(images.ProcessingHistory, "/images/<int:image_id>/processing-history")
    api.add_resource(images.TransformationSchema, "/transformations")
    api.add_resource(categories.CategoryList, "/categories")
    api.add_resource(categories.CategoryDetail, "/categories/<int:category_id>")
    api.add_resource(descriptors.DescriptorExtract, "/descriptors/extract")
    api.add_resource(descriptors.ImageDescriptors, "/images/<int:image_id>/descriptors")
    api.add_resource(search.SimpleSearch, "/search/simple")
    api.add_resource(search.Feedback, "/search/feedback")
    api.add_resource(search.SearchResults, "/search/<int:session_id>/results")
    api.add_resource(search.Weights, "/search/<int:session_id>/weights")
    api.add_resource(search.Iterations, "/search/<int:session_id>/iterations")
    api.add_resource(search.SearchEvaluation, "/search/<int:session_id>/evaluation")
    api.add_resource(search.EvaluationHistory, "/evaluation/history")
    api.add_resource(search.SavedEvaluation, "/evaluation/history/<int:evaluation_id>")
    api.add_resource(evaluation.EvaluationRun, "/evaluation/run")
    api.add_resource(evaluation.EvaluationResults, "/evaluation/results")
    api.add_resource(dashboard.Dashboard, "/dashboard")
    return bp
