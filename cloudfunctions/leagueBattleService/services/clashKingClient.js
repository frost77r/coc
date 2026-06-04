const axios = require('axios');

const CLASHKING_API_BASE_URL = 'https://api.clashk.ing';
// Timeout in ms
const TIMEOUT = 10000;

function encodeTag(tag) {
  if (!tag) return '';
  if (tag.startsWith('#')) {
    return '%23' + tag.substring(1);
  }
  return tag;
}

// Create an axios instance
const apiClient = axios.create({
  baseURL: CLASHKING_API_BASE_URL,
  timeout: TIMEOUT
});

// Request interceptor to add token if it exists in environment variables
apiClient.interceptors.request.use(config => {
  const token = process.env.CLASHKING_TOKEN;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Get player legends data
 * @param {string} playerTag 
 */
async function getPlayerLegends(playerTag) {
  try {
    const res = await apiClient.get(`/player/${encodeTag(playerTag)}/legends`);
    return res.data;
  } catch (error) {
    console.error(`ClashKing API Error (Legends) for ${playerTag}:`, error.message);
    return null; // Return null on error
  }
}

/**
 * Get player stats data
 * @param {string} playerTag 
 */
async function getPlayerStats(playerTag) {
  try {
    const res = await apiClient.get(`/player/${encodeTag(playerTag)}/stats`);
    return res.data;
  } catch (error) {
    console.error(`ClashKing API Error (Stats) for ${playerTag}:`, error.message);
    return null; // Return null on error
  }
}

module.exports = {
  getPlayerLegends,
  getPlayerStats,
  encodeTag
};
