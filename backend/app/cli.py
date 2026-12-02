"""Flask CLI: ``flask init-db`` and ``flask import-dataset``."""
import click
import pandas as pd
from flask import current_app
from flask.cli import with_appcontext

from app.extensions import db
from app.models import Category, Image, ImageCategory, User


def register_cli(app):
    @app.cli.command("init-db")
    @with_appcontext
    def init_db():
        """Create all tables (use migrations in production)."""
        db.create_all()
        click.echo("Tables created.")

    @app.cli.command("import-dataset")
    @click.option("--features-dir", default=None, help="Directory containing metadata.csv (default FEATURES_DIR)")
    @click.option("--dataset-root", default=None, help="Dataset root (default DATASET_ROOT)")
    @click.option("--owner", default=None, help="Username owning the images; omit for SHARED read-only dataset")
    @with_appcontext
    def import_dataset(features_dir, dataset_root, owner):
        """Register the indexed dataset images (and their categories) in the database."""
        from pathlib import Path
        fdir = Path(features_dir or current_app.config["FEATURES_DIR"])
        if dataset_root:
            current_app.config["DATASET_ROOT"] = Path(dataset_root).resolve()
        meta = pd.read_csv(fdir / "metadata.csv")
        owner_id = None
        if owner:
            u = User.query.filter_by(username=owner).first()
            if not u:
                raise click.ClickException(f"Unknown user: {owner}")
            owner_id = u.id
        cats: dict[int, int] = {}
        for lab, name in meta[meta["label"] >= 0][["label", "label_name"]].drop_duplicates().itertuples(index=False):
            c = Category.query.filter_by(user_id=owner_id, parent_id=None, name=str(name)).first()
            if c is None:
                c = Category(name=str(name), user_id=owner_id)
                db.session.add(c)
                db.session.flush()
            cats[int(lab)] = c.id
        existing = {i for (i,) in db.session.query(Image.index_id).filter(Image.index_id.isnot(None)).all()}
        new = meta[~meta["image_id"].isin(existing)]
        db.session.bulk_insert_mappings(Image, [dict(
            user_id=owner_id, filename=r.filename, file_path=r.rel_path, width=int(r.width), height=int(r.height),
            format=r.format, file_size=int(r.file_size), is_dataset=True, index_id=int(r.image_id),
            content_hash=r.md5) for r in new.itertuples()])
        db.session.flush()
        idmap = dict(db.session.query(Image.index_id, Image.id).filter(Image.index_id.in_(new["image_id"].tolist())).all())
        links = [dict(image_id=idmap[int(r.image_id)], category_id=cats[int(r.label)])
                 for r in new.itertuples() if int(r.label) in cats]
        db.session.bulk_insert_mappings(ImageCategory, links)
        db.session.commit()
        click.echo(f"Imported {len(new)} images ({len(existing)} already present), {len(cats)} categories.")
