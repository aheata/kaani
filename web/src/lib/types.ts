export type Island = {
  id: number;
  name: string;
  atoll: string | null;
  category: string | null;
  usage?: string | null;
  area_ha?: number | null;
  lon: number;
  lat: number;
  source?: string;
};

export type MapPoint = {
  id: number;
  name: string;
  atoll: string | null;
  category: string | null;
  lon: number;
  lat: number;
};

export type HotspotIsland = {
  island: Pick<Island, "id" | "name" | "atoll" | "category" | "lat" | "lon">;
  closest_approach_km: number | null;
  tau_h?: number | null;
  center_percent: number | null;
  major_percent: number | null;
  label: string | null;
  inside_cone: boolean;
  major_radius_km: number;
};

export type HotspotResponse = {
  storm_id: string;
  storm_name: string;
  count: number;
  method: string;
  note: string;
  results: HotspotIsland[];
};

/** Instant popup content before Open-Meteo weather arrives. */
export type IslandPreview = {
  island: Pick<Island, "id" | "name" | "atoll" | "category" | "lat" | "lon">;
  closest_approach_km?: number | null;
  distance_now_km?: number | null;
  center_percent?: number | null;
  major_percent?: number | null;
  label?: string | null;
  inside_cone?: boolean;
  path_probability?: IslandForecast["impacts"]["proximity"]["path_probability"];
};

export type ValueAt = {
  value: number | null;
  at: string | null;
};

export type ThresholdHours = {
  threshold: number;
  hours_exceeded: number;
  share_of_hours: number | null;
  sample_hours?: number;
  note: string;
};

export type StormGeometry = {
  center: GeoJSON.Feature;
  track: GeoJSON.Feature;
  track_points: GeoJSON.FeatureCollection;
  cone: GeoJSON.Feature;
};

export type ActiveStorm = {
  id: string;
  name: string;
  alt_names: string[];
  jtwc_id?: string;
  jtwc_warning_nr?: number;
  category: string;
  status: string;
  intensity_note: string;
  headline: string;
  summary: string;
  fetched_at?: string;
  auto_refresh?: {
    jtwc_url?: string;
    warning_nr?: number | null;
    refreshed_at?: string;
    distance_jtwc_km?: number | null;
    unchanged?: boolean;
  };
  current: {
    valid_at: string;
    lat: number;
    lon: number;
    wind_kt: number;
    gust_kt: number;
    wind_kmh: number;
    gust_kmh: number;
    movement_deg: number;
    movement_kt: number;
    pressure_mb: number;
    distance_from_male_km: number;
  };
  motion?: {
    speed_kt: number;
    speed_kmh: number;
    direction_deg: number | null;
    direction_label: string | null;
    change_kt: number | null;
    change_kmh: number | null;
    prev_speed_kt: number | null;
    lookback_h: number;
    observed_kt?: number | null;
    note?: string;
  };
  track: Array<{
    tau_h: number;
    valid_at: string;
    lat: number;
    lon: number;
    wind_kt: number;
    kind: string;
  }>;
  official_warning: {
    authority: string;
    level: string;
    coverage?: string;
    coverage_label?: string;
    issued_at: string;
    valid_until: string;
    text: string;
    source_url: string;
    atolls?: Array<{
      code: string;
      name: string;
      focus?: boolean;
    }>;
  };
  impact_corridor: {
    note: string;
    focus_atolls: string[];
  };
  male_context: {
    distance_now_km: number;
    distance_source?: string;
    distance_jtwc_km?: number;
    distance_mms_km?: number | null;
    closest_approach: {
      distance_km: number | null;
      tau_h?: number;
      wind_kt?: number | null;
      hit_at?: string | null;
    };
    band: string | null;
  };
  countdown?: {
    title: string;
    target_at: string | null;
    target_kind: string;
    distance_km?: number | null;
    window_starts_at?: string;
    window_ends_at?: string;
    window_label?: string;
    note?: string;
  };
  crossing_window?: {
    label: string;
    starts_at: string;
    ends_at: string;
    source: string;
  };
  geometry: StormGeometry;
  sources: Array<{ name: string; role: string; url?: string; product?: string }>;
  disclaimer: string;
};

export type IslandForecast = {
  island: Island;
  weather: {
    provider: string;
    fetched_at: string;
    timezone?: string;
    current?: Record<string, number | string | null>;
    hourly?: Record<string, Array<number | string | null>>;
    daily?: Record<string, Array<number | string | null>>;
    units?: Record<string, Record<string, string>>;
  };
  marine: {
    provider: string;
    fetched_at: string;
    current?: Record<string, number | string | null>;
    hourly?: Record<string, Array<number | string | null>>;
    units?: Record<string, Record<string, string>>;
  };
  impacts: {
    method: string;
    disclaimer: string;
    expected_maxima: {
      wind_speed_kmh: ValueAt;
      wind_gust_kmh: ValueAt;
      precipitation_mm: ValueAt;
      wave_height_m: ValueAt;
    };
    threshold_hours: {
      wind_speed: ThresholdHours;
      wind_gust: ThresholdHours;
      precipitation: ThresholdHours;
      wave_height: ThresholdHours;
    };
    proximity: {
      status: string;
      note: string;
      radii_km: number[];
      storm_name?: string;
      distance_now_km?: number;
      closest_approach_km?: number | null;
      band?: string | null;
      in_focus_corridor?: boolean;
      radii?: Record<string, boolean>;
      closest_approach?: {
        distance_km?: number | null;
        tau_h?: number;
        wind_kt?: number | null;
        valid_at?: string;
      };
      path_probability?: {
        percent: number | null;
        label: string | null;
        strike_radius_km: number;
        uncertainty_km: number;
        inside_cone: boolean;
        by_radius_km?: Record<string, number | null>;
        center?: {
          percent: number | null;
          label: string | null;
          radius_km: number;
          title: string;
          description: string;
        };
        major_field?: {
          percent: number | null;
          label: string | null;
          radius_km: number;
          gale_radius_km?: number;
          title: string;
          description: string;
        };
      };
    };
  };
  storm?: {
    id: string;
    name: string;
  };
  warnings: {
    status: string;
    note: string;
    authority?: string;
    level?: string;
    issued_at?: string;
    valid_until?: string;
    text?: string;
    source_url?: string;
  };
};
