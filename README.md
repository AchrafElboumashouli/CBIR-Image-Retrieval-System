# Intelligent Photo Library --- Content-Based Image Retrieval (CBIR)

A web application for managing image collections and retrieving visually
similar images using **Content-Based Image Retrieval (CBIR)**. The
project combines computer vision, image processing, feature-based
similarity search, and interactive relevance feedback using the
**Re-weighting Type-1** method.

> Developed by **Achraf Elboumashouli** and **Ghizlane Afailal Trebak**.

------------------------------------------------------------------------

## Project Overview

Traditional image search often relies on filenames, tags, or textual
descriptions. This application takes a visual approach: it extracts
numerical descriptors from images and compares them to find visually
similar results.

Users can upload and organize images, explore their visual descriptors,
search for similar images, and provide relevance feedback. The feedback
is used to adapt the feature weights and refine the next retrieval
iteration.

## Application Screenshots

The following screenshots illustrate the main areas of the application.
Keep the image files in the repository's root-level `images/` folder
with the exact filenames shown below.

### Dashboard and Authentication

  -------------------------------------------------------------------------
  Dashboard                            Authentication
  ------------------------------------ ------------------------------------
  ![Dashboard](images/Dashboard.png)   ![Authentication](images/auth.png)

  -------------------------------------------------------------------------

### Image Library and Categories

  --------------------------------------------------------------------------
  Image Gallery                       Categories
  ----------------------------------- --------------------------------------
  ![Image                             ![Categories](images/Categories.png)
  gallery](images/Gallery.png)        

  --------------------------------------------------------------------------

### Image Processing and Descriptors

  ------------------------------------------------------------------------------------------------
  Image Studio                 Image Details                Feature Descriptors
  ---------------------------- ---------------------------- --------------------------------------
  ![Image processing           ![Image                      ![Feature
  studio](images/Studio.png)   details](images/Image.png)   descriptors](images/Descriptors.png)

  ------------------------------------------------------------------------------------------------

### Retrieval Evaluation

  ----------------------------------------------------------------------------------------
  Evaluation --- Run 1         Evaluation --- Run 2          Evaluation --- Run 3
  ---------------------------- ----------------------------- -----------------------------
  ![Evaluation results         ![Evaluation results          ![Evaluation results
  1](images/Evluation-1.png)   2](images/Evaluation-2.png)   3](images/Evaluation-3.png)

  ----------------------------------------------------------------------------------------

------------------------------------------------------------------------

## Key Features

-   **Image library management:** upload, browse, search, download, and
    delete images.
-   **Hierarchical categories:** organize images using parent and child
    categories.
-   **Image processing studio:** preview or save transformations such as
    grayscale conversion, RGB-to-HSV conversion, brightness and contrast
    adjustment, histogram equalization, thresholding, filtering, edge
    detection, resizing, cropping, and rotation.
-   **Visual feature extraction:** inspect color and texture descriptors
    for each image.
-   **CBIR search:** search using an existing image or an uploaded query
    image, then display the Top-K visually similar results.
-   **Interactive relevance feedback:** mark retrieved images as
    relevant or non-relevant and refine the search.
-   **Re-weighting Type-1:** adapt the importance of individual feature
    components using the dispersion of retrieved and relevant images.
-   **Evaluation:** calculate retrieval metrics and inspect experiment
    results.

## How the CBIR Pipeline Works

### 1. Feature Extraction

Each image is resized to 256 × 256 pixels and represented by a
**232-dimensional feature vector** composed of six descriptor blocks:

\[ F(I) = \[H\_{RGB}, H\_{HSV}, M, D, GLCM, LBP\] \]

  ------------------------------------------------------------------------
  Descriptor            Description                             Dimensions
  --------------------- --------------------- ----------------------------
  RGB histogram         8 bins for each of                              24
                        the 3 RGB channels    

  HSV histogram         Joint histogram with                           128
                        8 × 4 × 4 bins        

  Color moments         Mean, standard                                  18
                        deviation, and        
                        skewness in RGB and   
                        HSV spaces            

  Dominant colors       5 dominant colors,                              20
                        each represented by   
                        RGB values and a      
                        proportion            

  GLCM                  Contrast,                                       32
                        correlation, energy,  
                        and homogeneity       
                        across 2 distances    
                        and 4 angles          

  LBP                   Local Binary Pattern                            10
                        uniform histogram,    
                        with P = 8 and R = 1  

  **Total**                                                        **232**
  ------------------------------------------------------------------------

The descriptor blocks are normalized using the project's `zscore_block`
normalization configuration. The same saved feature configuration and
normalization parameters are used for indexing and query extraction.

### 2. Indexing and Similarity Search

The application extracts and stores feature vectors in an index. At
query time, it extracts the query image's feature vector and compares it
with the indexed vectors using weighted Euclidean distance:

\[ D(q,x) = `\sqrt{
\frac{\sum_{i=1}^{232} w_i(q_i-x_i)^2}
{\sum_{i=1}^{232} w_i}
}`{=tex} \]

For the initial search, all feature weights are equal. The system ranks
the images by ascending distance and returns the Top-K results.

### 3. Relevance Feedback --- Re-weighting Type-1

After reviewing the results, the user marks images as relevant. The
application then calculates a weight for each feature component:

\[ w_i\^{(k+1)} = `\frac{\epsilon+\sigma_{D_k,i}}`{=tex}
{`\epsilon`{=tex}+`\sigma`{=tex}\_{R_k,i}},
`\qquad `{=tex}`\epsilon=0.0001`{=tex} \]

Where:

-   (D_k) is the set of images retrieved at iteration (k).
-   (R_k) is the set of images explicitly marked relevant at iteration
    (k).
-   (`\sigma`{=tex}\_{D_k,i}) is the standard deviation of feature
    component (i) across the retrieved set.
-   (`\sigma`{=tex}\_{R_k,i}) is the standard deviation of feature
    component (i) across the relevant set.
-   (w_i) is an individual feature-component weight.

The weights are recomputed at each iteration from the current retrieved
and relevant sets; they are not cumulatively multiplied by previous
weights. In this implementation, non-relevant labels are stored but are
not directly used in the Type-1 weight formula. The query vector is, by
default, updated to the mean of the explicitly relevant feature vectors
before the next search.

This creates an interactive, human-in-the-loop retrieval process: user
judgments guide the system's feature weighting and subsequent ranking.

### 4. Evaluation

The project includes retrieval evaluation metrics:

-   **Precision@K**
-   **Recall@K**
-   **F1-score**
-   **Average Precision (AP)**
-   **Mean Average Precision (MAP)**

Evaluation runs use dataset category labels as relevance judgments.
These labels support offline experiments; they are not a replacement for
user feedback during normal interactive search.

------------------------------------------------------------------------

## Technology Stack

  -----------------------------------------------------------------------
  Part                                Technologies
  ----------------------------------- -----------------------------------
  Frontend                            React, TypeScript, Vite, Tailwind
                                      CSS, Recharts

  Backend                             Python, Flask, Flask-RESTful

  Authentication                      Flask-JWT-Extended

  Database                            PostgreSQL, SQLAlchemy,
                                      Flask-Migrate

  Computer vision and image           OpenCV, Pillow, scikit-image
  processing                          

  Numerical processing and machine    NumPy, SciPy, scikit-learn
  learning utilities                  

  Data and experiment utilities       pandas, Matplotlib
  -----------------------------------------------------------------------

## Architecture

``` text
React + TypeScript frontend
          |
          | HTTP / JSON / multipart requests
          | JWT authentication
          v
Flask REST API
          |
          +---- Image and category services
          |
          +---- Descriptor extraction and normalization
          |
          +---- Indexing and CBIR retrieval
          |
          +---- Relevance Feedback / Re-weighting Type-1
          |
          +---- Evaluation services
          |
          +-------------------+
          |                   |
          v                   v
      PostgreSQL        Local file storage
                        Feature vectors / index
                        Images / reports
```

## Repository Structure

``` text
.
├── backend/
│   ├── app/
│   │   ├── descriptors/       # Color and texture feature extraction
│   │   ├── evaluation/        # Retrieval metrics and evaluation runner
│   │   ├── indexing/          # Feature index construction
│   │   ├── models/            # Database models
│   │   ├── relevance_feedback/# Re-weighting Type-1 and feedback iterations
│   │   ├── retrieval/         # Distance calculation and search engine
│   │   ├── routes/            # REST API endpoints
│   │   ├── services/          # Application services
│   │   └── transformations/  # Image processing operations
│   ├── migrations/
│   ├── requirements.txt
│   └── run.py
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── contexts/
│   │   ├── pages/
│   │   └── services/
│   └── package.json
├── database/
│   └── schema.sql
├── experiments/
└── README.md
```

## Dataset

The project README and indexing scripts refer to the **GHIM-10K**
dataset. The dataset is not bundled with this README. Place your dataset
in a local directory and configure `DATASET_ROOT` to point to it.

For automatic category labels, organize images in category
subdirectories, for example:

``` text
data/
└── dataset/
    ├── category_a/
    │   ├── image_001.jpg
    │   └── image_002.jpg
    └── category_b/
        ├── image_003.jpg
        └── image_004.jpg
```

Only use a numeric labeling strategy if the dataset's documented file
ordering has been verified. Do not assume labels from filenames or
folder order without checking the dataset documentation.

If you publish an image dataset, make sure you have the right to
redistribute it and include any required attribution or license
information.

------------------------------------------------------------------------

## Installation and Local Setup

### Prerequisites

-   Python 3.11 or later
-   Node.js and npm
-   PostgreSQL
-   Git

### 1. Clone the repository

``` bash
git clone https://github.com/AchrafElboumashouli/CBIR-Image-Retrieval-System.git
cd CBIR-Image-Retrieval-System
```

### 2. Configure environment variables

Create local `.env` files based on the supplied examples:

``` bash
cp .env.example .env
cp frontend/.env.example frontend/.env
```

On Windows PowerShell, use:

``` powershell
Copy-Item .env.example .env
Copy-Item frontend/.env.example frontend/.env
```

Edit the files with your local database URL and application settings.
Never commit real passwords, secret keys, SMTP credentials, or
production tokens.

### 3. Set up the backend

``` bash
cd backend
python -m venv .venv
```

Activate the virtual environment:

**Windows PowerShell**

``` powershell
.venv\Scripts\Activate.ps1
```

**macOS / Linux**

``` bash
source .venv/bin/activate
```

Install dependencies:

``` bash
pip install -r requirements.txt
```

Configure the database and dataset path in your environment. Then run
the migrations:

``` bash
flask --app run.py db upgrade -d migrations
```

Inspect the dataset and build the feature index:

``` bash
python scripts/inspect_dataset.py --dataset ../data/dataset
python scripts/build_index.py --dataset ../data/dataset
```

Run the backend:

``` bash
python run.py
```

> The project also provides a demo dataset seeding script. Its generated
> data is intended for a quick technical smoke test and should not be
> treated as scientifically valid evaluation data.

### 4. Set up the frontend

Open a second terminal:

``` bash
cd frontend
npm install
npm run dev
```

Use the local URL printed by Vite in the terminal.

------------------------------------------------------------------------

## Security and Data Notes

-   Do not upload `.env` files or real credentials.
-   Keep virtual environments, `node_modules`, Python cache files, and
    generated runtime data out of Git.
-   Confirm that you have permission to publish the images in your
    dataset.
-   Large datasets may be better distributed separately or managed with
    Git LFS, depending on their size and license.
-   The repository's `.env.example` files should contain placeholders
    only.

## Authors

**Achraf Elboumashouli**\
**Ghizlane Afailal Trebak**

## Project Topics

`Content-Based Image Retrieval` · `Artificial Intelligence` ·
`Computer Vision` · `Image Processing` · `Relevance Feedback` ·
`Re-weighting Type-1` · `Python` · `React` · `Flask`
