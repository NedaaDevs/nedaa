import axios, { AxiosRequestConfig } from "axios";
import { File } from "expo-file-system";

// Types
import type { TData, RequestMethod, RequestOptions, Response } from "@/types/api";

// Feedback
import { NetworkStatusBanner } from "@/components/feedback/NetworkStatusBanner";

import i18n from "@/localization/i18n";
import { getUserAgent } from "@/utils/userAgent";

const API_URL = process.env.EXPO_PUBLIC_API_URL;

// The rule sees that axios also exports a named `create`. This is the documented factory on the
// default instance, which is a different thing.
// eslint-disable-next-line import/no-named-as-default-member
const apiInstance = axios.create({
  baseURL: API_URL,
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
    "Access-Control-Allow-Origin": "*",
    "User-Agent": getUserAgent(),
  },
  validateStatus: (status) => status >= 200 && status < 300,
});

const validateApiUrl = (): boolean => {
  if (!API_URL) {
    console.error("API_URL is not defined in environment variables");
    return false;
  }
  return true;
};

const makeApiRequest = (
  method: RequestMethod,
  url: string,
  data: TData,
  contentType = "application/json",
  { quiet = false }: RequestOptions = {}
): Promise<Response> => {
  // Check if API_URL is available before proceeding
  if (!validateApiUrl()) {
    return Promise.resolve({
      data: null,
      message: "API_URL is not configured",
      status: 0,
      success: false,
      errors: ["API configuration missing"],
    });
  }

  const params = new URLSearchParams(data).toString();

  const config: AxiosRequestConfig = {
    method,
    url: `${API_URL}${url}${method === "GET" ? (params.length ? `?${params}` : "") : ""}`,
    headers: {
      "Content-Type": contentType,
      Accept: "application/json",
      "Access-Control-Allow-Origin": "*",
      "User-Agent": getUserAgent(),
    },
    validateStatus: function (status: number) {
      return status >= 200 && status < 300;
    },
  };

  if (method !== "GET") {
    data.data = data;
  }

  return apiInstance(config)
    .then((response) => {
      const statusNumber = response.status;
      const success = statusNumber >= 200 && statusNumber < 300;
      return {
        data: response.data,
        status: statusNumber,
        success,
      } as Response;
    })
    .catch((error) => {
      const banner = quiet ? null : NetworkStatusBanner;
      let message = error?.response?.data?.error;
      const statusNumber = error?.response?.status;
      let errors = [];

      if (error.code === "NETWORK_ERROR" || error.code === "ERR_NETWORK") {
        message = "Network Error";
        banner?.showOffline(i18n.t("network.messages.serverUnavailable"));
      } else if (error.code === "ECONNABORTED" || error.message.includes("timeout")) {
        message = "Request timeout";
        banner?.showSlow(i18n.t("network.messages.timeout"));
      } else if (error.response) {
        message = error.response.data?.error || error.message;
        errors = error.response.data?.errors ?? [];

        if (statusNumber >= 500) {
          banner?.showError(i18n.t("network.messages.serverError"));
        } else if (statusNumber === 0) {
          banner?.showOffline(i18n.t("network.messages.offline"));
        }
      } else {
        banner?.showError(i18n.t("network.messages.error"));
      }

      return { message, status: statusNumber, success: false, errors };
    });
};

export const apiGet = <T = any>(
  url: string,
  params: TData = {},
  options: RequestOptions = {}
): Promise<Response<T>> => makeApiRequest("GET", url, params, undefined, options);

// ─── Reusable file download ─────────────────────────────────────────────────

export type DownloadFileProgress = {
  bytesWritten: number;
  /** Total expected bytes, or -1 when the server omits the Content-Length header. */
  totalBytes: number;
};

export type DownloadFileOptions = {
  signal?: AbortSignal;
  headers?: Record<string, string>;
  onProgress?: (data: DownloadFileProgress) => void;
};

export type DownloadFileResult = {
  success: boolean;
  uri?: string;
  /** True when the download was skipped or aborted via the signal. */
  cancelled?: boolean;
  message?: string;
};

/**
 * Downloads a remote file to disk via the native downloader (handles binary and
 * the full response without buffering in JS). Reports incremental progress via
 * onProgress and supports cancellation via signal. The destination's directory
 * must already exist.
 */
export const downloadFile = async (
  url: string,
  destination: File,
  options: DownloadFileOptions = {}
): Promise<DownloadFileResult> => {
  const { signal, headers, onProgress } = options;

  if (signal?.aborted) {
    return { success: false, cancelled: true, message: "cancelled" };
  }

  try {
    // Caller headers win over the default UA so a specific call can override if ever needed.
    const mergedHeaders = { "User-Agent": getUserAgent(), ...headers };
    await File.downloadFileAsync(url, destination, {
      idempotent: true,
      headers: mergedHeaders,
      signal,
      onProgress,
    });
    return { success: true, uri: destination.uri };
  } catch (error) {
    try {
      if (destination.exists) destination.delete();
    } catch {
      // ignore — partial-file cleanup is best-effort
    }
    // An aborted signal surfaces as a rejection; report it as a cancel.
    if (signal?.aborted) {
      return { success: false, cancelled: true, message: "cancelled" };
    }
    return {
      success: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
};
