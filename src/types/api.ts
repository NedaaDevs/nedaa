export type SuccessResponse<T = any> = {
  data: T;
  message?: string;
  status: number;
  success: true;
};

export type ErrorResponse = {
  message: string;
  errors?: unknown[];
  status?: number;
  success: false;
};

export type Response<T = any> = SuccessResponse<T> | ErrorResponse;

export type TData = {
  [key: string]: any;
};

/** A quiet request shows no network banner on failure: work the reader never asked for. */
export type RequestOptions = { quiet?: boolean };

export type RequestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
