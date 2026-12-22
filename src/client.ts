import {ApiKeyAuthenticationProvider, ApiKeyLocation, type RequestAdapter, type RequestOption, type SerializationWriterFactoryRegistry} from "@microsoft/kiota-abstractions";
import {FetchRequestAdapter, HttpClient, MiddlewareFactory, setRequestHeader, type FetchRequestInit, type Middleware} from "@microsoft/kiota-http-fetchlibrary";
import {NullSafeJsonSerializationWriterFactory} from "./serialization";

export interface SalableOptions {
  apiKey: string;
}

/**
 * What every API version's client shares: authentication and the `version` header.
 * The clients themselves are generated from versions.json: `Salable` for v1 and
 * `SalableV2`, `SalableV3`, and so on for later versions. Each one carries its version's
 * request builders and models on `api` and sends the same version on every request,
 * so the two cannot disagree.
 */
export abstract class SalableBase {
  /** API version this client was built for. Sent on the `version` header. */
  public readonly apiVersion: string;

  private readonly adapter: FetchRequestAdapter;

  protected constructor(apiKeyOrOptions: string | SalableOptions, apiVersion: string) {
    const apiKey = (typeof apiKeyOrOptions === "string" ? apiKeyOrOptions : apiKeyOrOptions?.apiKey)?.trim() ?? "";
    if (apiKey === "") {
      throw new Error("salable: api key is required");
    }
    this.apiVersion = apiVersion;
    this.adapter = createAdapter(apiKey, apiVersion);
  }

  /** Builds this version's generated client on the shared adapter. */
  protected connect<T>(create: (adapter: RequestAdapter) => T): T {
    const client = create(this.adapter);
    // Must run after the generated factory, which registers the stock JSON serializer;
    // re-registering replaces the application/json factory with the null-safe one.
    const writerRegistry = this.adapter.getSerializationWriterFactory() as SerializationWriterFactoryRegistry;
    if (writerRegistry.registerDefaultSerializer) {
      writerRegistry.registerDefaultSerializer(NullSafeJsonSerializationWriterFactory);
    }
    return client;
  }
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
