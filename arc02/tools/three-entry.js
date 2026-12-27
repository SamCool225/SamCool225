// Что берём из three@0.170.0. Пересобрать: npx esbuild tools/three-entry.js --bundle --minify --format=iife --global-name=THREE --outfile=src/vendor/three.min.js
export { WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, Object3D, BufferGeometry, BufferAttribute, Float32BufferAttribute,
 BoxGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, PlaneGeometry, CircleGeometry, RingGeometry, LatheGeometry, TubeGeometry, ExtrudeGeometry, ShapeGeometry, Shape, Path,
 CatmullRomCurve3, Curve, Vector2, Vector3, Matrix4, Quaternion, Euler, Color, MathUtils,
 MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, PointsMaterial, Points, LineBasicMaterial, LineSegments, EdgesGeometry, Sprite, SpriteMaterial,
 DirectionalLight, PointLight, SpotLight, HemisphereLight, AmbientLight, CanvasTexture, PMREMGenerator, Fog,
 ACESFilmicToneMapping, SRGBColorSpace, DoubleSide, BackSide, FrontSide, AdditiveBlending, PCFSoftShadowMap, RepeatWrapping, WebGLRenderTarget, HalfFloatType } from 'three';
