from app.extensions import db

from .user import utcnow


class ImageCategory(db.Model):
    __tablename__ = "image_categories"
    image_id = db.Column(db.Integer, db.ForeignKey("images.id", ondelete="CASCADE"), primary_key=True)
    category_id = db.Column(db.Integer, db.ForeignKey("categories.id", ondelete="CASCADE"), primary_key=True, index=True)


class Image(db.Model):
    """Gallery image. ``parent_id`` records lineage: transformed images never overwrite originals.

    Dataset images are shared (``user_id`` NULL, ``is_dataset`` True) and read-only; their
    ``file_path`` is relative to DATASET_ROOT. Other files are relative to DATA_DIR.
    """
    __tablename__ = "images"
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    filename = db.Column(db.String(255), nullable=False, index=True)
    file_path = db.Column(db.String(512), nullable=False)
    width = db.Column(db.Integer, nullable=False)
    height = db.Column(db.Integer, nullable=False)
    format = db.Column(db.String(16), nullable=False)
    file_size = db.Column(db.Integer, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
    parent_id = db.Column(db.Integer, db.ForeignKey("images.id", ondelete="SET NULL"), nullable=True, index=True)
    operation = db.Column(db.String(64), nullable=True)
    operation_params = db.Column(db.JSON, nullable=True)
    is_dataset = db.Column(db.Boolean, nullable=False, default=False, index=True)
    index_id = db.Column(db.Integer, unique=True, nullable=True)     # id in image_ids.npy
    content_hash = db.Column(db.String(32), nullable=True, index=True)
    categories = db.relationship("Category", secondary="image_categories", back_populates="images")


class Category(db.Model):
    __tablename__ = "categories"
    __table_args__ = (db.UniqueConstraint("user_id", "parent_id", "name", name="uq_category_name_per_parent"),)
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(128), nullable=False)
    parent_id = db.Column(db.Integer, db.ForeignKey("categories.id", ondelete="CASCADE"), nullable=True, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    images = db.relationship("Image", secondary="image_categories", back_populates="categories")


class ImageDescriptor(db.Model):
    __tablename__ = "image_descriptors"
    __table_args__ = (db.UniqueConstraint("image_id", "descriptor_type", name="uq_descriptor_per_image"),)
    id = db.Column(db.Integer, primary_key=True)
    image_id = db.Column(db.Integer, db.ForeignKey("images.id", ondelete="CASCADE"), nullable=False, index=True)
    descriptor_type = db.Column(db.String(32), nullable=False)
    feature_path = db.Column(db.String(512), nullable=False)
    configuration = db.Column(db.JSON, nullable=True)
    created_at = db.Column(db.DateTime(timezone=True), default=utcnow, nullable=False)
