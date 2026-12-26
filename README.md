# Mishie AI Backend

A small Express backend for Mishie AI. It forwards chat requests to Google
Gemini using Node.js 18+'s built-in `fetch`.

## Setup

1. Install Node.js 18 or newer.
2. Install dependencies with `npm install`.
3. Create a `.env` file and set your Gemini API key:

   ```env
   GEMINI_API_KEY=your-gemini-api-key
   PORT=3000
   ```

4. Start the backend:

   ```sh
   npm start
   ```

The health endpoint is `GET /` and returns:

```json
{ "status": "Mishie backend live" }
```

## Chat API

`POST /api/chat`

Request body:

```json
{
  "message": "Explain photosynthesis",
  "mode": "study",
  "name": "Mishie",
  "history": [
    { "role": "user", "content": "What is a plant cell?" },
    { "role": "assistant", "content": "A plant cell is..." }
  ]
}
```

`mode` must be `bestie` or `study`. `history` is optional and accepts
`user` and `assistant` roles; assistant messages are sent to Gemini as `model`.
Successful requests return `{ "reply": "..." }`. Missing API configuration or
Gemini errors return HTTP 500 with an error message.
