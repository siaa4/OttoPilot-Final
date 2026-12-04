
import { useRef, useState, useEffect } from 'react'
import GlobeView from 'react-globe.gl'
import './Globe.css'

function Globe() {
  // Gives us access to the globe so we can control its movement
  const globeRef = useRef()

  // Controls whether the user has activated Explore mode
  const [isExploring, setIsExploring] = useState(false)

  // Controls whether the user is currently interacting
  const [isInteracting, setIsInteracting] = useState(false)

  // Automatically rotate the globe when it is not being used
  useEffect(() => {
    const globe = globeRef.current

    if (!globe) return

    const controls = globe.controls()

    // Enable automatic rotation
    controls.autoRotate = !isInteracting

    // Set a slow, natural rotation speed
    controls.autoRotateSpeed = 0.35

    // Only allow manual movement after Explore is clicked
    controls.enableRotate = isExploring
    controls.enableZoom = isExploring

  }, [isExploring, isInteracting])

  return (
    <div className="globe-wrapper">

      <GlobeView
        ref={globeRef}
        globeImageUrl="//unpkg.com/three-globe/example/img/earth-blue-marble.jpg"
        backgroundColor="rgba(0,0,0,0)"
        atmosphereColor="#4da6ff"
        atmosphereAltitude={0.18}
        width={window.innerWidth}
        height={window.innerHeight}
        onGlobeClick={() => setIsInteracting(true)}
      />

      {!isExploring && (
        <div className="explore-overlay">
          <h1>Explore the World</h1>

          <p>Your next adventure starts here.</p>

          <button onClick={() => setIsExploring(true)}>
            Explore the Globe
          </button>
        </div>
      )}

    </div>
  )
}

export default Globe
