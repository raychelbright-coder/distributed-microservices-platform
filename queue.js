const amqp = require('amqplib');

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@rabbitmq:5672';
const QUEUE_NAME = 'joke_submissions';

let channel = null;

// Connect to RabbitMQ with retry logic
async function connectWithRetry(retries = 15, delay = 4000) {
    for (let i = 0; i < retries; i++) {
        try {
            const connection = await amqp.connect(RABBITMQ_URL);
            channel = await connection.createChannel();

            // durable: true ensures the queue survives a RabbitMQ restart
            await channel.assertQueue(QUEUE_NAME, { durable: true });
            console.log('Connected to RabbitMQ and queue asserted');

            connection.on('error', (err) => {
                console.error('RabbitMQ connection error:', err.message);
                channel = null;
            });

            return;
        } catch (err) {
            console.log(`RabbitMQ attempt ${i + 1} failed: ${err.message}. Retrying...`);
            await new Promise(res => setTimeout(res, delay));
        }
    }
    console.error('Could not connect to RabbitMQ after retries');
}

connectWithRetry();

// Publish a message to the queue
async function publish(message) {
    if (!channel) {
        throw new Error('RabbitMQ channel not available');
    }
    const content = Buffer.from(JSON.stringify(message));
    // persistent: true ensures message survives a RabbitMQ container restart
    channel.sendToQueue(QUEUE_NAME, content, { persistent: true });
    console.log('Message published to queue:', message);
}

module.exports = { publish };
