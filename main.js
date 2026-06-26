const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");
const https = require("https");
const zlib = require("zlib");

const APP_NAME = "ClassiLauncherMC";
const GAME_FOLDER_NAME = "ClassiRenderMC-Assets";
const GAME_MAIN_FILE = "main.py";
const GAME_ZIP_URL = "https://github.com/Astro-Tech-Inc/ClassiRenderMC-Assets/archive/refs/heads/main.zip";

let mainWindow = null;

function getInstallDirectory() {
  return path.join(app.getPath("userData"));
}

function getGameDirectory() {
  return path.join(getInstallDirectory(), GAME_FOLDER_NAME);
}

function getGameMainPath() {
  return path.join(getGameDirectory(), GAME_MAIN_FILE);
}

function getVenvDirectory() {
  return path.join(getInstallDirectory(), ".venv");
}

function getVenvPythonPath() {
  if (process.platform === "win32") {
    return path.join(getVenvDirectory(), "Scripts", "python.exe");
  }

  return path.join(getVenvDirectory(), "bin", "python");
}

function getZipPath() {
  return path.join(getInstallDirectory(), "game.zip");
}

function sendStatus(text) {
  if (mainWindow) {
    mainWindow.webContents.send("status", text);
  }
}

function cleanUsername(input) {
  let clean = "";

  for (const char of input || "") {
    if (/^[a-zA-Z0-9_]$/.test(char)) {
      clean += char;
    }
  }

  if (!clean) {
    clean = "Player";
  }

  if (clean.length > 16) {
    clean = clean.slice(0, 16);
  }

  return clean;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function runCommand(command, args, cwd, visible = false) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      shell: false,
      windowsHide: !visible
    });

    child.on("close", (code) => {
      resolve(code === 0);
    });

    child.on("error", () => {
      resolve(false);
    });
  });
}

async function commandWorks(command, args) {
  return await runCommand(command, args, getInstallDirectory(), false);
}

async function getPythonCommand() {
  if (await commandWorks("py", ["-3", "--version"])) {
    return { command: "py", args: ["-3"] };
  }

  if (await commandWorks("python", ["--version"])) {
    return { command: "python", args: [] };
  }

  if (await commandWorks("python3", ["--version"])) {
    return { command: "python3", args: [] };
  }

  return null;
}

function downloadFile(url, destination) {
  return new Promise((resolve) => {
    const file = fs.createWriteStream(destination);

    https.get(url, (response) => {
      if (response.statusCode === 301 || response.statusCode === 302) {
        file.close();
        fs.unlinkSync(destination);
        downloadFile(response.headers.location, destination).then(resolve);
        return;
      }

      if (response.statusCode !== 200) {
        file.close();
        resolve(false);
        return;
      }

      response.pipe(file);

      file.on("finish", () => {
        file.close();
        resolve(true);
      });
    }).on("error", () => {
      try {
        file.close();
      } catch {}

      resolve(false);
    });
  });
}

async function extractZipWithPowerShell(zipPath, destination) {
  const command = "powershell";
  const args = [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    `Expand-Archive -Force -Path "${zipPath}" -DestinationPath "${destination}"`
  ];

  return await runCommand(command, args, getInstallDirectory(), false);
}

async function downloadAndExtractGameFiles() {
  const installDir = getInstallDirectory();
  const gameDir = getGameDirectory();
  const zipPath = getZipPath();
  const extractedDir = path.join(installDir, "ClassiRenderMC-Assets-main");

  ensureDir(installDir);

  try {
    if (fs.existsSync(gameDir)) {
      fs.rmSync(gameDir, { recursive: true, force: true });
    }

    if (fs.existsSync(extractedDir)) {
      fs.rmSync(extractedDir, { recursive: true, force: true });
    }

    if (fs.existsSync(zipPath)) {
      fs.rmSync(zipPath, { force: true });
    }
  } catch {
    sendStatus("Failed to clean old game files.");
    return false;
  }

  sendStatus("Downloading game files...");

  const downloaded = await downloadFile(GAME_ZIP_URL, zipPath);

  if (!downloaded) {
    sendStatus("Failed to download game files.");
    return false;
  }

  sendStatus("Extracting game files...");

  const extracted = await extractZipWithPowerShell(zipPath, installDir);

  if (!extracted) {
    sendStatus("Failed to extract game files.");
    return false;
  }

  try {
    if (!fs.existsSync(extractedDir)) {
      sendStatus("Extracted folder was not found.");
      return false;
    }

    fs.renameSync(extractedDir, gameDir);

    if (fs.existsSync(zipPath)) {
      fs.rmSync(zipPath, { force: true });
    }
  } catch {
    sendStatus("Failed to install extracted game files.");
    return false;
  }

  if (!fs.existsSync(getGameMainPath())) {
    sendStatus("main.py was not found.");
    return false;
  }

  sendStatus("Game files installed.");
  return true;
}

async function ensureGameFiles() {
  if (fs.existsSync(getGameMainPath())) {
    return true;
  }

  return await downloadAndExtractGameFiles();
}

async function ensureVenv() {
  const venvPython = getVenvPythonPath();

  if (fs.existsSync(venvPython)) {
    return true;
  }

  const python = await getPythonCommand();

  if (!python) {
    sendStatus("Python 3 is missing.");
    return false;
  }

  sendStatus("Creating Python environment...");

  const args = [...python.args, "-m", "venv", getVenvDirectory()];
  const ok = await runCommand(python.command, args, getInstallDirectory(), false);

  if (!ok || !fs.existsSync(venvPython)) {
    sendStatus("Failed to create Python environment.");
    return false;
  }

  return true;
}

async function ensurePanda3D() {
  const venvPython = getVenvPythonPath();

  const alreadyInstalled = await runCommand(
    venvPython,
    ["-c", "import panda3d"],
    getInstallDirectory(),
    false
  );

  if (alreadyInstalled) {
    return true;
  }

  sendStatus("Installing Panda3D...");

  await runCommand(
    venvPython,
    ["-m", "pip", "install", "--upgrade", "pip"],
    getInstallDirectory(),
    false
  );

  const installed = await runCommand(
    venvPython,
    ["-m", "pip", "install", "panda3d"],
    getInstallDirectory(),
    false
  );

  if (!installed) {
    sendStatus("Failed to install Panda3D.");
    return false;
  }

  return true;
}

async function prepareGame() {
  ensureDir(getInstallDirectory());

  if (!(await ensureVenv())) {
    return false;
  }

  if (!(await ensurePanda3D())) {
    return false;
  }

  if (!(await ensureGameFiles())) {
    return false;
  }

  return true;
}

async function launchGame(username) {
  const clean = cleanUsername(username);

  if (!(await prepareGame())) {
    return false;
  }

  const python = getVenvPythonPath();
  const mainPy = getGameMainPath();
  const gameDir = getGameDirectory();

  if (!fs.existsSync(mainPy)) {
    sendStatus("main.py is missing.");
    return false;
  }

  sendStatus("Launching ClassiRenderMC...");

  const child = spawn(
    python,
    [mainPy, "--username", clean],
    {
      cwd: gameDir,
      shell: false,
      windowsHide: false
    }
  );

  child.on("close", () => {
    sendStatus("Ready.");
  });

  child.on("error", () => {
    sendStatus("Failed to launch game.");
  });

  return true;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 760,
    height: 560,
    resizable: false,
    title: APP_NAME,
    backgroundColor: "#111318",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.removeMenu();
  mainWindow.loadFile("index.html");
}

ipcMain.handle("launch-game", async (event, username) => {
  return await launchGame(username);
});

ipcMain.handle("update-files", async () => {
  return await downloadAndExtractGameFiles();
});

ipcMain.handle("reinstall-env", async () => {
  sendStatus("Reinstalling Python environment...");

  try {
    if (fs.existsSync(getVenvDirectory())) {
      fs.rmSync(getVenvDirectory(), { recursive: true, force: true });
    }
  } catch {
    sendStatus("Failed to remove Python environment.");
    return false;
  }

  if (!(await ensureVenv())) {
    return false;
  }

  if (!(await ensurePanda3D())) {
    return false;
  }

  sendStatus("Python environment reinstalled.");
  return true;
});

ipcMain.handle("open-folder", async () => {
  const folder = fs.existsSync(getGameDirectory()) ? getGameDirectory() : getInstallDirectory();
  ensureDir(folder);
  shell.openPath(folder);
  return true;
});

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  app.quit();
});