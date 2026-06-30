require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const os = require('os');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// --------------------------------------------------
// LOGGING UTILITY
// --------------------------------------------------
function saveLogToFile(logData) {
    try {
        const logsDir = path.join(__dirname, 'logs');
        if (!fs.existsSync(logsDir)) {
            fs.mkdirSync(logsDir);
        }
        
        // Format: 2026-06-30_15-45-20.json
        const now = new Date();
        const timestamp = now.toISOString()
            .replace(/T/, '_')
            .replace(/:/g, '-')
            .split('.')[0];
            
        // Append milliseconds to avoid filename collision if multiple requests happen in the same second
        const ms = now.getMilliseconds().toString().padStart(3, '0');
        const filename = `${timestamp}_${ms}.json`;
        
        const filePath = path.join(logsDir, filename);
        fs.writeFileSync(filePath, JSON.stringify(logData, null, 2), 'utf-8');
        console.log(`\n[Log Saved]: ${filePath}\n`);
    } catch (err) {
        console.error('Error saving log to file:', err.message);
    }
}

// --------------------------------------------------
// SIMPLE PING ENDPOINT
// --------------------------------------------------
app.get('/ping', (req, res) => {
    res.json({
        status: "OK"
    });
});

// --------------------------------------------------
// EXISTING ENDPOINTS
// --------------------------------------------------
// GET /
app.get('/', (req, res) => {
    res.json({
        status: "Server Running",
        message: "JioCX Test Server"
    });
});

// GET /health
app.get('/health', (req, res) => {
    res.json({
        status: "healthy",
        time: new Date().toISOString()
    });
});

// GET /check-ip
app.get('/check-ip', async (req, res) => {
    try {
        const response = await axios.get('https://api.ipify.org?format=json');
        res.json({
            publicIp: response.data.ip
        });
    } catch (error) {
        console.error('Error fetching IP:', error.message);
        res.status(500).json({
            error: "Failed to fetch public IP",
            details: error.message
        });
    }
});

// GET /debug
app.get('/debug', async (req, res) => {
    let publicOutboundIp = "";
    try {
        const response = await axios.get('https://api.ipify.org?format=json');
        publicOutboundIp = response.data.ip;
    } catch (error) {
        publicOutboundIp = "Error fetching IP: " + error.message;
    }

    res.json({
        hostname: os.hostname(),
        platform: os.platform(),
        nodeVersion: process.version,
        environment: process.env.NODE_ENV || 'development',
        uptime: os.uptime(),
        websiteIp: "If available",
        publicOutboundIp: publicOutboundIp
    });
});

// --------------------------------------------------
// NEW TEST AUTH ENDPOINT
// --------------------------------------------------
app.get('/test-auth', async (req, res) => {
    const { JIO_BASE_URL, JIO_USERNAME, JIO_PASSWORD } = process.env;

    if (!JIO_BASE_URL || !JIO_USERNAME || !JIO_PASSWORD) {
        return res.status(500).json({
            success: false,
            error: "Missing JioCX credentials in .env file."
        });
    }

    const authHeader = 'Basic ' + Buffer.from(`${JIO_USERNAME}:${JIO_PASSWORD}`).toString('base64');
    const targetUrl = JIO_BASE_URL;
    const startTime = Date.now();

    try {
        const response = await axios({
            method: 'GET',
            url: targetUrl,
            headers: { 'Authorization': authHeader },
            timeout: 60000
        });
        
        const durationMs = Date.now() - startTime;

        const logData = {
            timestamp: new Date().toISOString(),
            request: {
                method: 'GET',
                url: targetUrl,
                headers: { 'Authorization': authHeader },
                query: {},
                body: {}
            },
            response: {
                status: response.status,
                headers: response.headers,
                data: response.data
            },
            durationMs
        };
        saveLogToFile(logData);

        res.status(response.status).json({
            success: true,
            status: response.status,
            response: response.data
        });

    } catch (error) {
        const durationMs = Date.now() - startTime;
        
        const logData = {
            timestamp: new Date().toISOString(),
            request: {
                method: 'GET',
                url: targetUrl,
                headers: { 'Authorization': authHeader },
                query: {},
                body: {}
            },
            error: {
                status: error.response ? error.response.status : 500,
                headers: error.response ? error.response.headers : {},
                message: error.message,
                axiosCode: error.code || 'N/A',
                stack: error.stack,
                data: error.response ? error.response.data : {}
            },
            durationMs
        };
        saveLogToFile(logData);
        
        const errorMsg = error.response ? (error.response.statusText || "Unauthorized") : error.message;

        res.status(logData.error.status).json({
            success: false,
            status: logData.error.status,
            error: errorMsg
        });
    }
});

// --------------------------------------------------
// PROXY ENDPOINT
// --------------------------------------------------
// ANY /test-jio
app.all('/test-jio', async (req, res) => {
    const { JIO_BASE_URL, JIO_USERNAME, JIO_PASSWORD } = process.env;

    // Check if ?url= parameter exists, otherwise fallback to JIO_BASE_URL
    const targetUrl = req.query.url || JIO_BASE_URL;

    // Create a copy of query parameters and remove 'url' if it exists so we don't pass it to Jio
    const queryParams = { ...req.query };
    delete queryParams.url;

    if (!targetUrl || !JIO_USERNAME || !JIO_PASSWORD) {
        return res.status(500).json({
            success: false,
            error: {
                message: "Missing JioCX credentials or Target URL."
            }
        });
    }

    const authHeader = 'Basic ' + Buffer.from(`${JIO_USERNAME}:${JIO_PASSWORD}`).toString('base64');
    
    // Forward headers exactly as received, except specific ones
    const headers = { ...req.headers };
    delete headers['host'];
    delete headers['content-length'];
    delete headers['authorization'];
    
    // Add our authorization
    headers['Authorization'] = authHeader;

    const startTime = Date.now();

    console.log(`\n--------------------------------------------------`);
    console.log(`Timestamp: ${new Date().toISOString()}`);
    console.log(`Method: ${req.method}`);
    console.log(`Target URL: ${targetUrl}`);
    console.log(`Request Headers:\n${JSON.stringify(headers, null, 2)}`);
    console.log(`Request Body:\n${JSON.stringify(req.body, null, 2)}`);

    try {
        const response = await axios({
            method: req.method,
            url: targetUrl,
            headers: headers,
            params: queryParams, // Forward remaining query parameters
            data: req.body,      // Forward incoming request body exactly as received
            timeout: 60000       // 60 seconds timeout
        });

        const durationMs = Date.now() - startTime;

        console.log(`HTTP Status: ${response.status}`);
        console.log(`Response Headers:\n${JSON.stringify(response.headers, null, 2)}`);
        console.log(`Response Body:\n${JSON.stringify(response.data, null, 2)}`);
        console.log(`Response Time: ${durationMs}ms`);
        console.log(`--------------------------------------------------\n`);

        const logData = {
            timestamp: new Date().toISOString(),
            request: {
                method: req.method,
                url: targetUrl,
                headers: headers,
                query: queryParams,
                body: req.body
            },
            response: {
                status: response.status,
                headers: response.headers,
                data: response.data
            },
            durationMs
        };
        saveLogToFile(logData);

        res.status(response.status).json({
            success: true,
            request: logData.request,
            response: logData.response,
            timing: { durationMs }
        });

    } catch (error) {
        const durationMs = Date.now() - startTime;
        
        console.log(`Status: ${error.response ? error.response.status : 'N/A'}`);
        console.log(`Error Code: ${error.code || 'N/A'}`);
        console.log(`Error Message: ${error.message}`);
        console.log(`Stack Trace:\n${error.stack}`);
        
        if (error.response) {
            console.log(`Response Headers:\n${JSON.stringify(error.response.headers, null, 2)}`);
            console.log(`Response Body:\n${JSON.stringify(error.response.data, null, 2)}`);
        }
        console.log(`Response Time: ${durationMs}ms`);
        console.log(`--------------------------------------------------\n`);

        const logData = {
            timestamp: new Date().toISOString(),
            request: {
                method: req.method,
                url: targetUrl,
                headers: headers,
                query: queryParams,
                body: req.body
            },
            error: {
                status: error.response ? error.response.status : 500,
                headers: error.response ? error.response.headers : {},
                message: error.message,
                axiosCode: error.code || 'N/A',
                stack: error.stack,
                data: error.response ? error.response.data : {}
            },
            durationMs
        };
        saveLogToFile(logData);

        const errorResponse = {
            success: false,
            request: logData.request,
            error: {
                status: logData.error.status,
                code: logData.error.axiosCode,
                message: logData.error.message,
                headers: logData.error.headers,
                data: logData.error.data
            },
            timing: { durationMs }
        };

        // Return the actual HTTP status code if available, otherwise 500
        res.status(logData.error.status).json(errorResponse);
    }
});

// 404 Handler for undefined routes
app.use((req, res) => {
    res.status(404).json({ error: "Not Found", message: "Endpoint does not exist." });
});

// Global Error Handler
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: "Internal Server Error", message: err.message });
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});
