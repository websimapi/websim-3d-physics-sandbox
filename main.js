import * as THREE from 'https://cdn.skypack.dev/three@0.136.0';
import { OrbitControls } from 'https://cdn.skypack.dev/three@0.136.0/examples/jsm/controls/OrbitControls.js';
import * as CANNON from 'https://cdn.skypack.dev/cannon-es@0.20.0';

class PhysicsSandbox {
  constructor() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.init());
    } else {
      this.init();
    }
  }

  async init() {
    this.objects = [];
    this.hands = [];
    this.setup();
    this.setupPhysics();
    this.setupLights();
    this.setupControls();
    await this.setupHandTracking();
    this.animate();
  }

  setup() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.renderer = new THREE.WebGLRenderer({ 
      canvas: document.getElementById('physics-canvas'),
      antialias: true 
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.position.set(0, 5, 10);
    
    const groundGeometry = new THREE.PlaneGeometry(50, 50);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x666666,
      roughness: 0.8,
      metalness: 0.2
    });
    this.ground = new THREE.Mesh(groundGeometry, groundMaterial);
    this.ground.rotation.x = -Math.PI / 2;
    this.scene.add(this.ground);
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

  async setupHandTracking() {
    const video = document.getElementById('webcam');
    const hands = new Hands({
      locateFile: (file) => {
        return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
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
        await hands.send({image: video});
      },
      width: 1280,
      height: 720
    });
    
    camera.start();

    const handGeometry = new THREE.SphereGeometry(0.05, 32, 32);
    const handMaterial = new THREE.MeshStandardMaterial({ 
      color: 0xff0000,
      transparent: true,
      opacity: 0.7
    });

    for (let h = 0; h < 2; h++) {
      const handPoints = [];
      for (let i = 0; i < 21; i++) {
        const point = new THREE.Mesh(handGeometry, handMaterial.clone());
        this.scene.add(point);
        handPoints.push(point);
      }
      this.hands.push(handPoints);
    }
  }

  onHandsResults(results) {
    this.hands.forEach(hand => {
      hand.forEach(point => {
        point.visible = false;
      });
    });

    if (results.multiHandLandmarks) {
      results.multiHandLandmarks.forEach((landmarks, handIndex) => {
        if (handIndex >= 2) return; 

        landmarks.forEach((landmark, pointIndex) => {
          const point = this.hands[handIndex][pointIndex];
          point.visible = true;
          
          point.position.set(
            (landmark.x - 0.5) * 10,
            -1 * (landmark.y - 0.5) * 10,
            -landmark.z * 10
          );
        });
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
    
    this.world.step(1/60);
    
    for (const object of this.objects) {
      object.mesh.position.copy(object.body.position);
      object.mesh.quaternion.copy(object.body.quaternion);
    }
    
    this.renderer.render(this.scene, this.camera);
  }
}

new PhysicsSandbox();