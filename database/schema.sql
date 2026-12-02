-- PostgreSQL schema generated from the SQLAlchemy models (see also backend/migrations).
-- Large feature vectors are NOT stored here: they live in data/features/*.npy.

CREATE TABLE users (
	id SERIAL NOT NULL, 
	username VARCHAR(64) NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_users_email ON users (email);
CREATE UNIQUE INDEX ix_users_username ON users (username);

CREATE TABLE categories (
	id SERIAL NOT NULL, 
	name VARCHAR(128) NOT NULL, 
	parent_id INTEGER, 
	user_id INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_category_name_per_parent UNIQUE (user_id, parent_id, name), 
	FOREIGN KEY(parent_id) REFERENCES categories (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_categories_parent_id ON categories (parent_id);
CREATE INDEX ix_categories_user_id ON categories (user_id);

CREATE TABLE images (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	filename VARCHAR(255) NOT NULL, 
	file_path VARCHAR(512) NOT NULL, 
	width INTEGER NOT NULL, 
	height INTEGER NOT NULL, 
	format VARCHAR(16) NOT NULL, 
	file_size INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	parent_id INTEGER, 
	operation VARCHAR(64), 
	operation_params JSON, 
	is_dataset BOOLEAN NOT NULL, 
	index_id INTEGER, 
	content_hash VARCHAR(32), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(parent_id) REFERENCES images (id) ON DELETE SET NULL, 
	UNIQUE (index_id)
);

CREATE INDEX ix_images_content_hash ON images (content_hash);
CREATE INDEX ix_images_is_dataset ON images (is_dataset);
CREATE INDEX ix_images_user_id ON images (user_id);
CREATE INDEX ix_images_parent_id ON images (parent_id);
CREATE INDEX ix_images_filename ON images (filename);

CREATE TABLE image_categories (
	image_id INTEGER NOT NULL, 
	category_id INTEGER NOT NULL, 
	PRIMARY KEY (image_id, category_id), 
	FOREIGN KEY(image_id) REFERENCES images (id) ON DELETE CASCADE, 
	FOREIGN KEY(category_id) REFERENCES categories (id) ON DELETE CASCADE
);

CREATE INDEX ix_image_categories_category_id ON image_categories (category_id);

CREATE TABLE image_descriptors (
	id SERIAL NOT NULL, 
	image_id INTEGER NOT NULL, 
	descriptor_type VARCHAR(32) NOT NULL, 
	feature_path VARCHAR(512) NOT NULL, 
	configuration JSON, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_descriptor_per_image UNIQUE (image_id, descriptor_type), 
	FOREIGN KEY(image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE INDEX ix_image_descriptors_image_id ON image_descriptors (image_id);

CREATE TABLE search_sessions (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	query_image_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	top_k INTEGER NOT NULL, 
	current_iteration INTEGER NOT NULL, 
	policy JSON, 
	iterations_meta JSON, 
	query_vector_path VARCHAR(512), 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(query_image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE INDEX ix_search_sessions_user_id ON search_sessions (user_id);

CREATE TABLE feature_weights (
	id SERIAL NOT NULL, 
	session_id INTEGER NOT NULL, 
	iteration INTEGER NOT NULL, 
	feature_index INTEGER NOT NULL, 
	weight FLOAT NOT NULL, 
	sigma_retrieved FLOAT, 
	sigma_relevant FLOAT, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_weight UNIQUE (session_id, iteration, feature_index), 
	FOREIGN KEY(session_id) REFERENCES search_sessions (id) ON DELETE CASCADE
);

CREATE INDEX ix_feature_weights_session_id ON feature_weights (session_id);

CREATE TABLE relevance_feedback (
	id SERIAL NOT NULL, 
	session_id INTEGER NOT NULL, 
	image_id INTEGER NOT NULL, 
	iteration INTEGER NOT NULL, 
	relevance VARCHAR(16) NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_feedback UNIQUE (session_id, image_id, iteration), 
	CONSTRAINT ck_relevance CHECK (relevance IN ('relevant','non_relevant','unmarked')), 
	FOREIGN KEY(session_id) REFERENCES search_sessions (id) ON DELETE CASCADE, 
	FOREIGN KEY(image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE INDEX ix_relevance_feedback_session_id ON relevance_feedback (session_id);

CREATE TABLE search_results (
	id SERIAL NOT NULL, 
	session_id INTEGER NOT NULL, 
	image_id INTEGER NOT NULL, 
	rank INTEGER NOT NULL, 
	distance FLOAT NOT NULL, 
	iteration INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_result_rank UNIQUE (session_id, iteration, rank), 
	FOREIGN KEY(session_id) REFERENCES search_sessions (id) ON DELETE CASCADE, 
	FOREIGN KEY(image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE INDEX ix_result_session_iter ON search_results (session_id, iteration);
