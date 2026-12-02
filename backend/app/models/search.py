from app.extensions import db

from .user import utcnow


class SearchSession(db.Model):
    __tablename__ = "search_sessions"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    query_image_id = db.Column(db.Integer, db.ForeignKey("images.id", ondelete="CASCADE"), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    top_k = db.Column(db.Integer, nullable=False)
    current_iteration = db.Column(db.Integer, nullable=False, default=0)
    policy = db.Column(db.JSON, nullable=True)                 # FeedbackPolicy used by this session
    iterations_meta = db.Column(db.JSON, nullable=True)        # [{iteration, time_ms, n_relevant, updated, warning}]
    query_vector_path = db.Column(db.String(512), nullable=True)


class SearchResult(db.Model):
    __tablename__ = "search_results"
    __table_args__ = (db.UniqueConstraint("session_id", "iteration", "rank", name="uq_result_rank"),
                      db.Index("ix_result_session_iter", "session_id", "iteration"))
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.Integer, db.ForeignKey("search_sessions.id", ondelete="CASCADE"), nullable=False)
    image_id = db.Column(db.Integer, db.ForeignKey("images.id", ondelete="CASCADE"), nullable=False)
    rank = db.Column(db.Integer, nullable=False)
    distance = db.Column(db.Float, nullable=False)
    iteration = db.Column(db.Integer, nullable=False, default=0)


class RelevanceFeedback(db.Model):
    __tablename__ = "relevance_feedback"
    __table_args__ = (db.UniqueConstraint("session_id", "image_id", "iteration", name="uq_feedback"),)
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.Integer, db.ForeignKey("search_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    image_id = db.Column(db.Integer, db.ForeignKey("images.id", ondelete="CASCADE"), nullable=False)
    iteration = db.Column(db.Integer, nullable=False)
    relevance = db.Column(db.String(16), nullable=False)       # relevant | non_relevant | unmarked
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    __table_args__ = __table_args__ + (db.CheckConstraint("relevance IN ('relevant','non_relevant','unmarked')", name="ck_relevance"),)


class FeatureWeight(db.Model):
    """Weights USED to produce the results of ``iteration`` (iteration 0 = all ones)."""
    __tablename__ = "feature_weights"
    __table_args__ = (db.UniqueConstraint("session_id", "iteration", "feature_index", name="uq_weight"),)
    id = db.Column(db.Integer, primary_key=True)
    session_id = db.Column(db.Integer, db.ForeignKey("search_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    iteration = db.Column(db.Integer, nullable=False)
    feature_index = db.Column(db.Integer, nullable=False)
    weight = db.Column(db.Float, nullable=False)
    sigma_retrieved = db.Column(db.Float, nullable=True)
    sigma_relevant = db.Column(db.Float, nullable=True)


class EvaluationRecord(db.Model):
    """Durable evaluation snapshot, independent of the live search-session row."""
    __tablename__ = "evaluation_records"
    __table_args__ = (db.UniqueConstraint("user_id", "session_id", name="uq_evaluation_user_session"),)
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = db.Column(db.Integer, nullable=False, index=True)
    title = db.Column(db.String(255), nullable=False)
    query_filename = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = db.Column(db.DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)
    snapshot = db.Column(db.JSON, nullable=False)
    is_deleted = db.Column(db.Boolean, nullable=False, default=False)
