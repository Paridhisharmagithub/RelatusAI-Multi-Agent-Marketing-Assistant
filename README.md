-----

# Relatus.AI 🤖✨

-----

## Project Description

**Relatus.AI** is a full-stack AI-powered marketing assistant designed to empower small businesses and marketing teams. It streamlines the entire campaign creation process by leveraging a crew of specialized AI agents for market research, strategy development, copywriting, and image generation.

All features are accessible via an intuitive conversational chatbot interface, enabling users to interact naturally with powerful AI tools to plan and execute effective marketing campaigns from start to finish.

-----

## ✨ Visual Architecture

### AI Agent Workflow

The core of Relatus.AI is a sequential workflow where specialized agents build upon each other's work to create a complete marketing package.

```
[ User Input: "Create a campaign for my new coffee shop" ]
       │
       ▼
┌──────────────────────┐
│ 1. Market Research   │
│   (Finds trends,     │
│    influencers)      │
└──────────────────────┘
       │
       ▼
┌──────────────────────┐
│ 2. Strategy Agent    │
│   (Defines message,  │
│    audience, tone)   │
└──────────────────────┘
       │
       ▼
┌──────────────────────┐
│ 3. Copywriting Agent │
│   (Writes ad copy,   │
│    social posts)     │
└──────────────────────┘
       │
       ▼
┌──────────────────────┐
│ 4. Image Agent       │
│   (Generates visual  │
│    concepts & art)   │
└──────────────────────┘
       │
       ▼
[ Final Output: Complete Campaign Package ]
```

### Folder Structure

```
Relatus.AI/
├── backend/                  # Express.js Backend API
│   ├── controllers/          # Request handlers
│   ├── models/               # Mongoose data models
│   ├── routes/               # API routes
│   └── utils/                # Helper functions & AI agents
│   └── server.ts             # Backend entry point
│
├── frontend/                 # Next.js Frontend Application
│   ├── components/           # Reusable React components
│   ├── pages/                # Next.js pages and API routes
│   ├── public/               # Static assets (images, fonts)
│   ├── styles/               # Tailwind CSS & global styles
│   └── utils/                # Frontend helper functions
│
├── .env.example              # Example environment variables
├── package.json              # Project dependencies & scripts
└── README.md                 # Project documentation
```

-----

## 🛠️ Tech Stack

| Category                   | Technology                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Frontend** 🎨            | Next.js, React, TypeScript, Tailwind CSS, Lottie                                                          |
| **Backend** ⚙️             | Node.js, Express.js                                                                                       |
| **AI Engine** 🧠           | Google Gemini API                                                                                         |
| **Database & Auth** 🔐     | Firebase (User Authentication), MongoDB with Mongoose                                                     |
| **Utilities** ✉️          | EmailJS (Contact Form)                                                                                    |

-----

## 🚀 Getting Started

Follow these steps to set up and run Relatus.AI on your local machine.

### Prerequisites

  * Node.js (v18 or later) and npm
  * Google Cloud project with the **Gemini API** enabled
  * Firebase project for user authentication
  * MongoDB database instance (local or cloud-hosted via Atlas)

### Installation & Setup

1.  **Clone the Repository:**

    ```bash
    git clone https://github.com/yourusername/Relatus.AI.git
    cd Relatus.AI
    ```

2.  **Install Dependencies:**
    This will install dependencies for both the frontend and backend.

    ```bash
    npm install
    ```

3.  **Configure Environment Variables:**
    Create a `.env` file in the root directory and add the following keys. Use `.env.example` as a template.

    ```env
    # Google Gemini
    GEMINI_API_KEY=your_gemini_api_key

    # Firebase
    FIREBASE_API_KEY=your_firebase_api_key
    # ... add other Firebase config keys as needed

    # MongoDB
    MONGODB_URI=your_mongodb_connection_string

    # EmailJS
    EMAILJS_SERVICE_ID=your_emailjs_service_id
    EMAILJS_TEMPLATE_ID=your_emailjs_template_id
    EMAILJS_PUBLIC_KEY=your_emailjs_public_key
    ```

4.  **Run the Application:**
    You'll need two separate terminals to run the backend and frontend servers concurrently.

      * **Terminal 1: Start the Backend Server**

        ```bash
        npm run backend
        ```

        The backend API will now be running on `http://localhost:5000`.

      * **Terminal 2: Start the Frontend Server**

        ```bash
        npm run frontend
        ```

        Open your browser and navigate to `http://localhost:3000` to access **Relatus.AI**.

-----

## Contributing

Contributions are welcome\! Feel free to open an issue to discuss a new feature or submit a pull request to improve Relatus.AI.

-----

## License

This project is licensed under the **MIT License**. See the `LICENSE` file for more details.