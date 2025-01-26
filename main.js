import * as THREE from 'https://cdn.skypack.dev/three@0.136.0';
import { OrbitControls } from 'https://cdn.skypack.dev/three@0.136.0/examples/jsm/controls/OrbitControls.js';
import * as CANNON from 'https://cdn.skypack.dev/cannon-es@0.20.0';

class PhysicsSandbox {
  constructor() {
    this.objects = [];
    this.hands = [];
    this.grabbedObjects = new Map();
    this.handOrigin = new THREE.Vector3(0, 0, 0);
    this.moveSpeed = 0.1;
    this.keyStates = {};
    this.handTrackingEnabled = false;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.init());
    } else {
      this.init();
    }
  }

  async init() {
    this.setup();
    this.setupPhysics();
    this.setupLights();
    this.setupControls();
    
    try {
      await this.setupHandTracking();
      this.updateHandTrackingStatus('Hand tracking enabled');
      this.handTrackingEnabled = true;
    } catch (error) {
      console.warn('Hand tracking initialization failed:', error);
      this.updateHandTrackingStatus('Hand tracking failed to initialize. Using keyboard controls only.');
      // Create dummy hand points for keyboard-only control
      this.setupDummyHands();
    }
    
    this.setupKeyboardControls();
    this.animate();
  }

  updateHandTrackingStatus(message) {
    const statusElement = document.getElementById('hand-tracking-status');
    if (statusElement) {
      statusElement.textContent = message;
    }
  }

  setupDummyHands() {
    const handGeometry = new THREE.SphereGeometry(0.05, 32, 32);
    const handMaterial = new THREE.MeshStandardMaterial({ 
      color: 0xff0000,
      transparent: true,
      opacity: 0.7
    });

    // Create single control point for keyboard manipulation
    for (let h = 0; h < 2; h++) {
      const handPoints = [];
      const handBodies = [];
      
      const point = new THREE.Mesh(handGeometry, handMaterial.clone());
      this.scene.add(point);
      point.position.set(0, 15, 0);
      handPoints.push(point);

      const handBody = new CANNON.Body({
        mass: 0,
        type: CANNON.Body.KINEMATIC,
        shape: new CANNON.Sphere(0.05),
        collisionResponse: true
      });
      this.world.addBody(handBody);
      handBodies.push(handBody);

      this.hands.push({ points: handPoints, bodies: handBodies });
    }
  }

  async setupHandTracking() {
    if (!window.Hands) {
      throw new Error('MediaPipe Hands library not loaded');
    }

    const video = document.getElementById('webcam');
    if (!video) {
      throw new Error('Webcam video element not found');
    }

    const hands = new Hands({
      locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`;
      }
    });

    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.5,
      minTrackingConfidence: 0.5
    });

    hands.onResults((results) => this.onHandsResults(results));

    const camera = new Camera(video, {
      onFrame: async () => {
        try {
          await hands.send({image: video});
        } catch (error) {
          console.warn('Hand tracking error:', error);
        }
      },
      width: 1280,
      height: 720
    });

    try {
      await camera.start();
    } catch (error) {
      throw new Error('Failed to start camera: ' + error.message);
    }

    // Setup hand visualization
    const handGeometry = new THREE.SphereGeometry(0.05, 32, 32);
    const handMaterial = new THREE.MeshStandardMaterial({ 
      color: 0xff0000,
      transparent: true,
      opacity: 0.7
    });

    for (let h = 0; h < 2; h++) {
      const handPoints = [];
      const handBodies = [];
      for (let i = 0; i < 21; i++) {
        const point = new THREE.Mesh(handGeometry, handMaterial.clone());
        this.scene.add(point);
        handPoints.push(point);

        const handBody = new CANNON.Body({
          mass: 0,
          type: CANNON.Body.KINEMATIC,
          shape: new CANNON.Sphere(0.05),
          collisionResponse: true
        });
        this.world.addBody(handBody);
        handBodies.push(handBody);
      }
      this.hands.push({ points: handPoints, bodies: handBodies });
    }
  }

  setup() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.renderer = new THREE.WebGLRenderer({ 
      canvas: document.getElementById('physics-canvas'),
      antialias: true 
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    
    // Set camera to top-down view
    this.camera.position.set(0, 20, 0);
    this.camera.lookAt(0, 0, 0);
    
    const groundGeometry = new THREE.PlaneGeometry(50, 50);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x666666,
      roughness: 0.8,
      metalness: 0.2
    });
    this.ground = new THREE.Mesh(groundGeometry, groundMaterial);
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(this.ground);
    
    // Add grid helper for better depth perception
    const gridHelper = new THREE.GridHelper(50, 50);
    this.scene.add(gridHelper);
  }

  setupPhysics() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.82, 0)
    });
    
    const groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane()
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);
  }

  setupLights() {
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(10, 20, 10);
    this.scene.add(directionalLight);
  }

  setupControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    
    document.getElementById('add-cube').addEventListener('click', () => this.addCube());
    document.getElementById('add-sphere').addEventListener('click', () => this.addSphere());
    document.getElementById('toggle-gravity').addEventListener('click', () => this.toggleGravity());
    document.getElementById('reset').addEventListener('click', () => this.reset());
    
    window.addEventListener('resize', () => this.handleResize());
  }

  setupKeyboardControls() {
    window.addEventListener('keydown', (event) => {
      this.keyStates[event.key.toLowerCase()] = true;
    });

    window.addEventListener('keyup', (event) => {
      this.keyStates[event.key.toLowerCase()] = false;
    });
  }

  checkGrabGesture(landmarks) {
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const distance = Math.sqrt(
      Math.pow(thumbTip.x - indexTip.x, 2) +
      Math.pow(thumbTip.y - indexTip.y, 2) +
      Math.pow(thumbTip.z - indexTip.z, 2)
    );
    return distance < 0.1; 
  }

  findNearestObject(position) {
    let nearestObject = null;
    let minDistance = 1.5; 

    this.objects.forEach(object => {
      const distance = position.distanceTo(object.mesh.position);
      if (distance < minDistance) {
        minDistance = distance;
        nearestObject = object;
      }
    });

    return nearestObject;
  }

  updateHandOrigin() {
    // Modified for more intuitive top-down control
    if (this.keyStates['w']) {
      this.handOrigin.z -= this.moveSpeed;
    }
    if (this.keyStates['s']) {
      this.handOrigin.z += this.moveSpeed;
    }
    if (this.keyStates['a']) {
      this.handOrigin.x -= this.moveSpeed;
    }
    if (this.keyStates['d']) {
      this.handOrigin.x += this.moveSpeed;
    }
    if (this.keyStates['q']) {
      this.handOrigin.y += this.moveSpeed;
    }
    if (this.keyStates['e']) {
      this.handOrigin.y -= this.moveSpeed;
    }
  }

  onHandsResults(results) {
    this.hands.forEach(hand => {
      hand.points.forEach(point => {
        point.visible = false;
      });
    });

    if (results.multiHandLandmarks) {
      results.multiHandLandmarks.forEach((landmarks, handIndex) => {
        if (handIndex >= 2) return;

        landmarks.forEach((landmark, pointIndex) => {
          const point = this.hands[handIndex].points[pointIndex];
          const body = this.hands[handIndex].bodies[pointIndex];
          point.visible = true;
          
          // Modified coordinate mapping for top-down perspective
          const position = new THREE.Vector3(
            (landmark.x - 0.5) * 10 + this.handOrigin.x,
            15 + (-landmark.z * 5), // Hands start higher up and move down with z
            (landmark.y - 0.5) * 10 + this.handOrigin.z // Y mapped to Z for top-down
          );
          
          point.position.copy(position);
          body.position.copy(position);
          body.velocity.set(0, 0, 0);
        });

        const isGrabbing = this.checkGrabGesture(landmarks);
        const palmPosition = new THREE.Vector3(
          (landmarks[0].x - 0.5) * 10 + this.handOrigin.x,
          15 + (-landmarks[0].z * 5),
          (landmarks[0].y - 0.5) * 10 + this.handOrigin.z
        );

        // Rest of the grabbing logic remains the same
        if (isGrabbing) {
          if (!this.grabbedObjects.has(handIndex)) {
            const nearestObject = this.findNearestObject(palmPosition);
            if (nearestObject) {
              this.grabbedObjects.set(handIndex, nearestObject);
              nearestObject.body.type = CANNON.Body.KINEMATIC;
            }
          }
        } else {
          const grabbedObject = this.grabbedObjects.get(handIndex);
          if (grabbedObject) {
            grabbedObject.body.type = CANNON.Body.DYNAMIC;
            const velocity = new CANNON.Vec3(
              Math.random() * 2 - 1,
              -5, // Drop downward
              Math.random() * 2 - 1
            );
            grabbedObject.body.velocity.copy(velocity);
            this.grabbedObjects.delete(handIndex);
          }
        }

        const grabbedObject = this.grabbedObjects.get(handIndex);
        if (grabbedObject) {
          grabbedObject.body.position.copy(palmPosition);
          grabbedObject.body.velocity.set(0, 0, 0);
        }
      });
    }
  }

  addCube() {
    const size = 1;
    const geometry = new THREE.BoxGeometry(size, size, size);
    const material = new THREE.MeshStandardMaterial({ 
      color: Math.random() * 0xffffff,
      roughness: 0.7,
      metalness: 0.3
    });
    const mesh = new THREE.Mesh(geometry, material);

    const body = new CANNON.Body({
      mass: 1,
      shape: new CANNON.Box(new CANNON.Vec3(size/2, size/2, size/2)),
      position: new CANNON.Vec3(
        (Math.random() - 0.5) * 5,
        5,
        (Math.random() - 0.5) * 5
      )
    });

    this.addObject(mesh, body);
  }

  addSphere() {
    const radius = 0.5;
    const geometry = new THREE.SphereGeometry(radius);
    const material = new THREE.MeshStandardMaterial({ 
      color: Math.random() * 0xffffff,
      roughness: 0.7,
      metalness: 0.3
    });
    const mesh = new THREE.Mesh(geometry, material);

    const body = new CANNON.Body({
      mass: 1,
      shape: new CANNON.Sphere(radius),
      position: new CANNON.Vec3(
        (Math.random() - 0.5) * 5,
        5,
        (Math.random() - 0.5) * 5
      )
    });

    this.addObject(mesh, body);
  }

  addObject(mesh, body) {
    this.scene.add(mesh);
    this.world.addBody(body);
    this.objects.push({ mesh, body });
  }

  toggleGravity() {
    this.world.gravity.y *= -1;
  }

  reset() {
    for (const object of this.objects) {
      this.scene.remove(object.mesh);
      this.world.removeBody(object.body);
    }
    this.objects = [];
  }

  handleResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    
    this.updateHandOrigin();
    
    this.world.step(1/60);
    
    for (const object of this.objects) {
      if (!this.grabbedObjects.has(0) || this.grabbedObjects.get(0) !== object) {
        if (!this.grabbedObjects.has(1) || this.grabbedObjects.get(1) !== object) {
          object.mesh.position.copy(object.body.position);
          object.mesh.quaternion.copy(object.body.quaternion);
        }
      }
    }
    
    this.renderer.render(this.scene, this.camera);
  }
}

new PhysicsSandbox();