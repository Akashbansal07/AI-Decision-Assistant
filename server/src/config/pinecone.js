const { Pinecone } = require("@pinecone-database/pinecone");
const logger = require("./logger");

let pineconeClient = null;

const connectPinecone = async () => {
  try {
    pineconeClient = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
    await pineconeClient.listIndexes();
    logger.info("Pinecone connected successfully");
    return pineconeClient;
  } catch (err) {
    logger.error(`Pinecone connection error: ${err.message}`);
    throw err;
  }
};

const getClient = () => {
  if (!pineconeClient) throw new Error("Pinecone not initialized");
  return pineconeClient;
};

module.exports = { connectPinecone, getClient };