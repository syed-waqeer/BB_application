# Ordering API

The backend for the ordering simulator, covering Digital Voice (`dv`) and Business Broadband (`bb`). It runs on Node, TypeScript and Express, and stores data in SQLite using Node's built-in `node:sqlite` driver.

## Run it locally

```bash
cd server
npm install
npm run dev
```

- **API:** http://localhost:4000/api/v1
- **Swagger docs:** http://localhost:4000/docs
- **Health check:** http://localhost:4000/health
- **OpenAPI JSON:** http://localhost:4000/openapi.json

To test a full order end to end with curl, run `bash smoke.sh [base_url]`.

## Configuration

| Env var | Default | Purpose |
|---|---|---|
| `PORT` | 4000 | Port the API listens on |
| `API_KEY` | (off) | When set, every `/api/*` call must send the `x-api-key` header. Set this whenever the API is hosted. |
| `DATA_DIR` | `../data` | Journey data: catalogue, reference data, addresses, appointment slots |
| `DB_FILE` | `./data/orders.db` | SQLite file for carts, orders and one-time codes |
| `OTP_CODE` | 9999 | The one-time code the API accepts |

## Endpoints

| Area | Endpoints | Payload shape |
|---|---|---|
| Catalogue | `GET /journeys`, `GET /journeys/{j}/catalogue`, `GET /journeys/{j}/reference`, `POST /journeys/{j}/quote` | Catalogue copied from BT's test site for DV, assumed for BB |
| Address | `GET /addresses?postcode=` | Copied from BT |
| One-time code | `POST /otp/send`, `POST /otp/verify` | Assumed |
| Appointments | `POST /graphql` (searchTimeSlotsV2) | Copied from BT |
| Cart | `POST /carts`, `GET /carts/{id}`, `PUT /carts/{id}/basket`, `PUT /carts/{id}/customer`, `POST /carts/{id}/credit-check`, `POST /carts/{id}/delivery`, `POST /carts/{id}/submit` | Create, delivery and submit copied from BT; the rest assumed |
| Orders | `GET /orders`, `GET /orders/{id}` (by order ID or reference number) | Assumed |

"Copied from BT" means the shape matches a request or response captured from BT's test environment.

Errors always come back as `{ "error": { "code", "message", "details" } }`. Status codes used are 400, 401, 403, 404, 409, 410, 422, 429 and 500.

## Test data

- **Postcodes:** `AB10 1AU` (dv) and `SP2 0AX` (bb)
- **One-time code:** `9999`
- **Credit check:** returns DECLINED when the last name is "Decline" and REFERRED when it's "Refer"

## Hosting

Build the image from the repository root:

```bash
docker build -f server/Dockerfile -t ordering-api .
```

Then point the UI at the hosted API by setting these in `.env.local`:

```
NEXT_PUBLIC_API_URL=https://<host>/api/v1
NEXT_PUBLIC_API_KEY=<key>
```

## BB Customer Led Journey (JV OpenAPI specs)

The 15 integration steps from `JV_OpenApiSpec/BB CLJ flow details.txt` are implemented in `src/bb/`. Paths follow the doc's **Apigee URLs**; payloads and methods follow the **spec files** (copied to `specs/bb/`). Where the doc's method differs from the spec's, both are accepted. Every request body is validated against the spec's schema, and responses are built in the spec's shapes. Mismatches between the doc and the specs are listed in `QUESTIONS.txt` (JV-1 to JV-15).

| Step | Endpoint |
|---|---|
| 1.1 / 1.3 | `GET /bt-business/v3/vlocity-catalogs/catalogs/{code}/offers[/{offerCode}]` (code `CTLG_SME_Digital_Broadband`) |
| 1.2 | `POST /external/salesforce/v1/priceMatrixData` |
| 2 | `POST /v1/augmented-discounts/cart-discount` |
| 3 | `GET /common/geographicAddressManagement/v1/geographicAddress?postcode=`, `GET /bt-business/v65/vlocity-accounts/premises/{id}` |
| 4 / 5 | `POST /bt-business/v3/vlocity-catalogs/catalogs/{code}/basket`, `GET` / `PUT` / `POST .../basket/{cartContextKey}` |
| 6 | `POST /external/v1/smartcomms/documents` (returns a PDF) |
| 7 / 13.2 | `GET /bt-business/v65/vlocity-accounts/record-types`, `POST /bt-business/v65/vlocity-accounts` |
| 8 / 13.1 | `POST /external/salesforce/v1/customerServiceAccount` |
| 9 | `POST /bt-business/v3/vlocity-carts` |
| 10 | `GET /bt-business/v2/cpq-vlocity-carts/{id}[/items]`, `PUT .../items`, `PUT` / `POST .../items/{itemId}/pricing`, `DELETE .../items/{itemId}` |
| 11 | `POST /external/salesforce/v64.0/contentVersion` |
| 12 | `POST /tmf/riskManagement/v5/productOrderRiskAssessment` (returns 202), then `GET .../{id}` to poll |
| 13.3 | `POST /bt-business/v65/vlocity-accounts/premises` |
| 14 | `PATCH` / `GET /tmf/productordermanagement/v5/productOrder/{id}`, `GET .../productOrder` |
| 15 | `POST /tmf/productordermanagement/v4/productorder/notification` and the marketplace callback `/bt/marketplace/status-callback-service/v1/status/tmf622[/{orderId}]` |

- **Index of all steps:** `GET /bb-clj`
- **Swagger:** `/docs` has a drop-down with every spec file, paths rewritten to the simulator.
- **Contract and flow test:** `npm run test:bb` runs steps 1 → 15 plus the error cases against a running API.

**Settings**

| Env var | Default | Purpose |
|---|---|---|
| `CALLBACK_URL` | (off) | Where step 15 status events are posted |
| `FULFILMENT_MS` | 5000 | Order timing: inProgress at 1× this value, completed at 3× |
| `RISK_MS` | 2000 | How long the credit check stays "acknowledged" before returning its result |

**Test data for the credit check (step 12):** it returns approved by default, rejected when the family name is "Decline", and referred when it's "Refer".
