<div align="center">
<img width="1200" height="475" alt="Google AI Studio Banner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Obsidian Forge

Obsidian Forge is an AI-powered video generation tool that leverages Google's Gemini API to transform text prompts into fully realized videos. It intelligently plans story scenes, generates consistent imagery, creates voiceover narration, and assembles everything into a downloadable video with optional background music.

## Features

- **Director Mode (Planning):** Automatically plans visual descriptions and narration scripts based on your prompt using Gemini.
- **AI Image Generation:** Generates high-quality images for each scene.
- **Text-to-Speech Narration:** Creates voiceovers for each scene using Gemini's audio capabilities (decoding PCM audio).
- **Video Assembly:** Combines images and audio into a video directly in your browser using the MediaRecorder API.
- **Customization Options:**
    - **Aspect Ratios:** Landscape (16:9), Portrait (9:16), Classic (4:3), Square (1:1), Cinema (21:9).
    - **Scene Counts:** Choose between 10, 20, or 30 scenes.
    - **Quality Settings:** Standard or High.
    - **Reference Images:** Upload an image to guide the visual style.
    - **Soundtrack:** Upload your own background music and adjust the mix volume.
- **Downloadable Output:** Export your creation as a video file (WebM or MP4) or download the audio track separately.

## Tech Stack

- **Frontend:** React, Vite, TypeScript
- **AI:** Google Gemini API (`@google/genai`)
- **Audio/Video:** Web Audio API, MediaRecorder API, Canvas API

## Getting Started

### Prerequisites

- Node.js installed on your machine.
- A Google Gemini API Key. You can get one from [Google AI Studio](https://aistudio.google.com/).

### Installation

1.  **Clone the repository:**
    ```bash
    git clone <repository-url>
    cd obsidian-forge
    ```

2.  **Install dependencies:**
    ```bash
    npm install
    ```

3.  **Environment Setup:**
    Create a `.env.local` file in the root directory and add your Gemini API Key:
    ```env
    GEMINI_API_KEY=your_api_key_here
    ```

4.  **Run the application:**
    ```bash
    npm run dev
    ```
    The app should now be running at `http://localhost:3000`.

## Usage

1.  **Enter a Prompt:** Describe the video you want to create (e.g., "A cyberpunk chase scene" or "A nature documentary"). You can also use the "Quick Forges" buttons for inspiration.
2.  **Configure Settings:**
    - Select the desired Aspect Ratio.
    - Choose the number of frames/scenes.
    - Set the quality level.
    - (Optional) Upload a reference image to influence the style.
    - (Optional) Upload a background music track.
3.  **Initiate Forge:** Click "Initiate Video Forge". The AI will plan the scenes, generate images, and create narration.
4.  **Review & Retry:** You can view the generated scenes. If a specific scene doesn't look right, you can retry generating that specific image.
5.  **Compile Video:** Once generation is complete, click "Compile Final Cut" to assemble the video.
6.  **Download:** Preview the video and download it in your preferred format (WebM or MP4).
