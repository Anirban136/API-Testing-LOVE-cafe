# JioCX UAT Connectivity Test Server

A simple Node.js Express application designed to verify JioCX UAT API connectivity and IP whitelisting from a Hostinger Business Web Hosting environment.

This project acts as a transparent proxy to confirm the server's outbound IP, API credentials, and automatically saves precise JSON debug logs of every request.

**IMPORTANT:** This application is ONLY for testing JioCX. It is deliberately simple and lightweight. It does not include databases or scalability features. The only objective is to verify that Hostinger can reach JioCX and fully log the transaction for debugging.

---

## Setup Instructions

### 1. Install Dependencies
Run the following command:
```bash
npm install
```

### 2. Configure the `.env` File
```env
PORT=3000
JIO_BASE_URL=
JIO_USERNAME=
JIO_PASSWORD=
```
- **`JIO_BASE_URL`**: Enter the exact JioCX UAT API URL provided by Jio. This will act as the default fallback.
- **`JIO_USERNAME`** & **`JIO_PASSWORD`**: Enter your provided JioCX credentials.

### 3. Start the Server
```bash
npm start
```

---

## Testing JioCX

### 1. Verify Authentication ONLY (`/test-auth`)

Use this endpoint when you want to isolate if a failure is due to a bad payload or bad credentials.

**Using Postman or Browser:**
Make a **GET** request to:
`http://localhost:3000/test-auth`

This calls the default `JIO_BASE_URL` with Basic Authentication but *without* any request payload.

**Returns:**
```json
{
    "success": true,
    "status": 200,
    "response": {}
}
```
*(Or `success: false` with the `401 Unauthorized` error if your credentials or IP whitelist are incorrect).*

### 2. Full API Proxy Testing (`/test-jio`)

The `/test-jio` endpoint acts as a **transparent proxy**. Whatever you send to it, it forwards directly to JioCX exactly as received. 

**Using Postman:**
1. Send a request to `http://localhost:3000/test-jio`.
2. Add any headers, query parameters, or raw JSON body.
3. The server forwards your request perfectly and injects your Basic Authentication from `.env`.

**How to override the target URL (`?url=`)**
If you want to test multiple JioCX APIs without constantly changing the `.env` file, you can pass the target URL as a query parameter!

Example:
`POST http://localhost:3000/test-jio?url=https://jiocxuat.jiocx.com/appgw/luv/sms/v1/send`

The server will ignore the `JIO_BASE_URL` in `.env` and forward your entire request to the provided `url`. (The `url` query parameter itself is stripped and *not* forwarded to Jio).

---

## Debug Logs

### Where JSON log files are stored
Every single time you call `/test-auth` or `/test-jio`, the Express server automatically creates a perfectly formatted JSON dump of the entire transaction (Request Headers, Body, Target URL, Status, Response Body, and Stack Traces if an error occurs).

These files are stored in the automatically created `logs/` directory at the root of the project.
Example: `logs/2026-06-30_15-45-20_000.json`

### How to send those logs to JioCX support
If an API request is failing and you need Jio support, do not send screenshots!
1. Perform the failing request via Postman.
2. Open the `logs/` folder.
3. Find the most recent `.json` file that correlates with your test.
4. Simply attach that raw `.json` file to your email to the Jio support team. It contains the exact internal information they need.

---

## Server Status Endpoints

### How to verify your Outbound IP (`/check-ip`)
Make a **GET** request to:
`http://localhost:3000/check-ip`

Compare the `publicIp` returned by this endpoint against the "Hostinger Website IP" shown in your hosting panel. 
If the IPs match exactly, your server is making outbound requests from the expected whitelisted IP. If they differ, ask Jio to whitelist the `publicIp` returned here.

### Simple Reachability Test (`/ping`)
Make a **GET** request to `http://localhost:3000/ping`.
Returns `{"status": "OK"}`. Useful for verifying the Express server is up and reachable from the outside internet.

### System Diagnostics (`/debug`)
Returns diagnostic information including Node version, platform, uptime, and the current public outbound IP.
