import {ApiKeyAuthenticationProvider, ApiKeyLocation, type RequestOption, type SerializationWriterFactoryRegistry} from "@microsoft/kiota-abstractions";
import {FetchRequestAdapter, HttpClient, MiddlewareFactory, setRequestHeader, type FetchRequestInit, type Middleware} from "@microsoft/kiota-http-fetchlibrary";
import {createSalable} from "./sdk/salable";
import {NullSafeJsonSerializationWriterFactory} from "./serialization";

/** The API version a client sends when the caller does not choose one. Moving this pin is a new release. */
export const pinnedApiVersion = "v1";

export interface SalableOptions {
  apiKey: string;
  /** Any version identifier the server supports. Defaults to {@link pinnedApiVersion}. */
  version?: string;
}

export class Salable {
  public readonly api: ReturnType<typeof createSalable>['api'];
  /** The version string sent on the `version` header of every request. */
  public readonly apiVersion: string;

  constructor(apiKeyOrOptions: string | SalableOptions) {
    const {apiKey, version} = resolveClientOptions(apiKeyOrOptions);
    const adapter = createAdapter(apiKey, version);
    this.apiVersion = version;
    this.api = createSalable(adapter).api;
    // Must run after createSalable, which registers the stock JSON serializer;
    // re-registering replaces the application/json factory with the null-safe one.
    const writerRegistry = adapter.getSerializationWriterFactory() as SerializationWriterFactoryRegistry;
    if (writerRegistry.registerDefaultSerializer) {
      writerRegistry.registerDefaultSerializer(NullSafeJsonSerializationWriterFactory);
    }
  }
}

function resolveClientOptions(apiKeyOrOptions: string | SalableOptions): {apiKey: string; version: string} {
  if (typeof apiKeyOrOptions === "string") {
    const apiKey = apiKeyOrOptions.trim();
    if (apiKey === "") {
      throw new Error("salable: api key is required");
    }
    return {apiKey, version: pinnedApiVersion};
  }
  const apiKey = apiKeyOrOptions?.apiKey?.trim() ?? "";
  if (apiKey === "") {
    throw new Error("salable: api key is required");
  }
  if (apiKeyOrOptions.version === undefined) {
    return {apiKey, version: pinnedApiVersion};
  }
  const version = apiKeyOrOptions.version.trim();
  if (version === "") {
    throw new Error("salable: api version is empty");
  }
  return {apiKey, version};
}

class VersionHeaderHandler implements Middleware {
  next: Middleware | undefined;

  constructor(private readonly version: string) {}

  execute(url: string, requestInit: RequestInit, requestOptions?: Record<string, RequestOption>): Promise<Response> {
    setRequestHeader(requestInit as FetchRequestInit, "version", this.version);
    if (!this.next) {
      throw new Error("salable: version header middleware has no next handler");
    }
    return this.next.execute(url, requestInit, requestOptions);
  }
}

function createAdapter(apiKey: string, version: string): FetchRequestAdapter {
  const authProvider = new ApiKeyAuthenticationProvider(
    "Bearer " + apiKey,
    "Authorization",
    ApiKeyLocation.Header
  );
  return new FetchRequestAdapter(
    authProvider,
    undefined, // Kiota's default parse-node factory
    undefined, // Kiota's default serializer factory
    httpClientWithVersion(version),
  );
}

function httpClientWithVersion(version: string): HttpClient {
  const middlewares = MiddlewareFactory.getDefaultMiddlewares();
  middlewares.unshift(new VersionHeaderHandler(version));
  // No custom fetch. The default chain already ends in a fetch handler.
  return new HttpClient(undefined, ...middlewares);
}
