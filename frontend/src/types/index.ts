export interface User { id: number; username: string; email: string; created_at: string }
export interface Category { id: number; name: string; parent_id: number | null; shared: boolean; image_count: number }
export interface ImageItem {
  id: number; filename: string; width: number; height: number; format: string; file_size: number;
  created_at: string; parent_id: number | null; operation: string | null; operation_params: Record<string, unknown> | null;
  is_dataset: boolean; index_id: number | null; url: string; thumb_url: string;
  categories?: { id: number; name: string }[];
}
export interface Paged<T> { items: T[]; total: number; page: number; per_page: number; pages: number }
export type Relevance = "relevant" | "non_relevant" | "unmarked";
export interface SearchResultItem {
  rank: number; distance: number; iteration: number; relevance: Relevance; category: string | null; image: ImageItem;
}
export interface IterationMeta {
  iteration: number; time_ms: number; method: string; n_relevant: number | null; n_retrieved?: number;
  updated: boolean; warning: string | null;
}
export interface SearchSession {
  session_id: number; query_image_id: number; top_k: number; current_iteration: number; method: string;
  policy: Record<string, unknown>; created_at: string; iterations: IterationMeta[];
  query_image?: ImageItem; results: SearchResultItem[]; execution_time_ms?: number;
  updated?: boolean; warning?: string | null; n_relevant?: number; n_retrieved?: number;
}
export interface FamilyWeight { name: string; mean_weight: number; relative_importance: number }
export interface WeightIteration {
  iteration: number; weights: number[]; sigma_retrieved: (number | null)[]; sigma_relevant: (number | null)[];
  families: FamilyWeight[];
}
export interface WeightsView {
  session_id: number; method: string; epsilon: number; feature_names: string[];
  blocks: { name: string; start: number; end: number; dim: number }[]; iterations: WeightIteration[]; note: string;
}
export interface DescriptorView {
  image_id: number; dimension: number; normalized: boolean;
  blocks: { name: string; start: number; end: number; dim: number }[];
  rgb_histogram: { bins: number; R: number[]; G: number[]; B: number[] };
  hsv_histogram: { bins: number[]; values: number[]; marginals: { H: number[]; S: number[]; V: number[] } };
  color_moments: { space: string; channel: string; mean: number; std: number; skewness: number }[];
  dominant_colors: { hex: string; rgb: number[]; proportion: number }[];
  glcm: { property: string; distance: number; angle: number; value: number }[];
  lbp_histogram: number[];
}
export interface ParamSpec { name: string; type: "int" | "float" | "bool" | "choice"; default: number | boolean | string; label: string; min: number | null; max: number | null; options: string[] | null }
export interface OperationSpec { key: string; label: string; group: string; params: ParamSpec[] }
export interface TransformPreview {
  preview: boolean; processed?: string; image?: ImageItem; info: Record<string, unknown>;
  histograms: { original: number[]; processed: number[] }; width?: number; height?: number;
}
export interface DashboardData {
  total_images: number; my_images: number; total_categories: number; searches: number;
  recent_activity: { type: string; label: string; id: number; at: string }[];
  dataset: null | {
    n_indexed: number; n_corrupted: number; n_duplicates: number; n_categories: number; formats: Record<string, number>;
    width_min: number; width_max: number; height_min: number; height_max: number; feature_dim: number;
    label_source: string; images_per_category: Record<string, number>; elapsed_seconds: number;
  };
  index_available: boolean;
}
export interface EvalSummaryRow {
  iteration: number;
  method?: string;
  precision_mean?: number | null;
  precision_std?: number | null;
  recall_mean?: number | null;
  recall_std?: number | null;
  f1_mean?: number | null;
  f1_std?: number | null;
  MAP?: number | null;
  AP_std?: number | null;
  search_time_ms_mean?: number | null;
  iteration_total_time_ms_mean?: number | null;
  [k: string]: number | string | null | undefined;
}
export interface EvalResult {
  run?: string;
  params: Record<string, unknown> & { feedback_type: string; n_queries: number; top_k: number; iterations: number };
  summary: EvalSummaryRow[];
  by_category: { category: number; category_name: string; iteration: number; precision: number; recall: number; f1: number; average_precision: number }[];
  weight_families?: { iteration: number; family: string; mean_weight: number; relative_importance: number }[];
}



export interface SavedSearchEvaluation {
  id: number;
  session_id: number;
  title: string;
  query_filename: string;
  created_at: string;
  updated_at: string;
  top_k: number;
  current_iteration: number;
  iterations: IterationMeta[];
  ground_truth: { category: string; source: string } | null;
  evaluation_available: boolean;
  evaluation_note: string | null;
  result: EvalResult;
}
export interface EvaluationHistoryResponse {
  evaluations: SavedSearchEvaluation[];
  aggregate: {
    evaluation_count: number;
    precision_mean: number | null;
    recall_mean: number | null;
    f1_mean: number | null;
    AP_at_k_mean: number | null;
    search_time_ms_mean: number | null;
    metrics_count: number;
  };
}
