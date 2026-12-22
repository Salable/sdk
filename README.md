# Salable Node SDK

The official Node.js SDK for the [Salable](https://salable.app) API. It wraps the REST API for products, plans, subscriptions, and the rest of the Salable resources.

## Table of Contents

- [Getting Started](#getting-started)
  - [Installation](#installation)
  - [Initialisation](#initialisation)
  - [API versions](#api-versions)
- [CRUD Pattern](#crud-pattern)
- [Error Handling](#error-handling)
- [Query Parameters](#query-parameters)
- [Pagination](#pagination)
- [Contributing](#contributing)

## Getting Started

### Installation

```bash
npm install @salable/sdk
```

### Initialisation

Create a single `Salable` instance using your secret API key. All API calls are made through this instance.

```typescript
import { Salable } from '@salable/sdk';

const salable = new Salable('your-api-key');
const products = await salable.api.products.get();
```

> Your API key is sent as a `Bearer` token on every request. Keep it secure and out of version control.

### API versions

`new Salable(...)` is the client for API `v1`, and it always will be. It never moves to a newer version, so upgrading the package does not change which API version your code calls.

Each later API version is a separate client created from `Salable`. When `v2` is published it will be `Salable.v2(...)`:

```typescript
const v1 = new Salable('your-api-key');
const v2 = Salable.v2('your-api-key');
```

A client has its own version's request builders and types on `api`, and sends that version on the `version` header of every request. The header always matches the types, so you cannot call one version of the API with another version's methods. Both clients can run side by side, so you can migrate call by call.

`Salable.apiVersions` lists the versions in the package you have installed. A client reports its own on `apiVersion`.

When an API version is deprecated, its entry point is marked `@deprecated`. Your editor shows the replacement and the date the version stops working. A later major release removes it.

## CRUD Pattern

Every resource follows the same fluent interface pattern:

| Operation | Method | Example |
|-----------|--------|---------|
| List all  | `.get()` | `salable.api.products.get()` |
| Get one   | `.byId(id).get()` | `salable.api.products.byId(id).get()` |
| Create    | `.post(body)` | `salable.api.products.post({ name: '...' })` |
| Update    | `.byId(id).put(body)` | `salable.api.products.byId(id).put({ name: '...' })` |
| Delete    | `.byId(id).delete()` | `salable.api.products.byId(id).delete()` |

Product import is `salable.api.products.importEscaped`. The HTTP path remains `/api/products/import`.

## Error Handling

All methods throw an `ErrorResponseBody` for non-2xx responses. Wrap calls in a `try/catch` block:

```typescript
try {
  const product = await salable.api.products.byId('product-id').get();
  console.log(product);
} catch (error) {
  console.error('API error:', error);
}
```

Common HTTP status codes returned:

| Status | Meaning |
|--------|---------|
| `400` | Bad request — check your request body |
| `401` | Unauthorised — check your API key |
| `403` | Forbidden — insufficient permissions |
| `404` | Resource not found |
| `429` | Rate limit exceeded |
| `500` | Internal server error |

## Query Parameters

Query parameters are passed via the optional `requestConfiguration` argument accepted by every `.get()` call. Types match the API: `limit` is a `string`, and `includeArchived` is `'true'` or `'false'`.

```typescript
await salable.api.products.get({
  queryParameters: {
    limit: '20',
    after: 'cursor-from-previous-page',
    before: 'cursor-for-previous-page',
    search: 'keyword',
  },
});
```

## Pagination

List responses include `nextCursor` and `previousCursor`. Pass the previous page's `nextCursor` as `after` to read the next page. Pass `previousCursor` as `before` to read the previous page.

```typescript
const page = await salable.api.products.get();
if (page?.nextCursor) {
  const next = await salable.api.products.get({
    queryParameters: { after: page.nextCursor },
  });
}
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how the client is generated and how API versions are added, deprecated, and removed.
