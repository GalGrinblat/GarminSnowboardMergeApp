'use client';

import React, { useState, useEffect, useRef } from 'react';

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

if (!API_KEY) {
  throw new Error('Google Maps API key is not defined in your environment variables. Please add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to your .env.local file.');
}

// Google Maps component using native API
const GoogleMapComponent = ({ path }: { path: Array<{ lat: number; lng: number }> }) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const polylineRef = useRef<google.maps.Polyline | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    // Check if Google Maps is already fully loaded
    if (typeof google !== 'undefined' && google.maps && google.maps.Map) {
      setIsLoaded(true);
      return;
    }

    // Check if script is already being loaded
    const existingScript = document.querySelector(`script[src*="maps.googleapis.com"]`);
    if (existingScript) {
      const checkLoaded = setInterval(() => {
        if (typeof google !== 'undefined' && google.maps && google.maps.Map) {
          clearInterval(checkLoaded);
          setIsLoaded(true);
        }
      }, 100);
      return () => clearInterval(checkLoaded);
    }

    // Load Google Maps script
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${API_KEY}`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      // Wait for google.maps.Map to be available
      const checkLoaded = setInterval(() => {
        if (typeof google !== 'undefined' && google.maps && google.maps.Map) {
          clearInterval(checkLoaded);
          setIsLoaded(true);
        }
      }, 100);
    };
    script.onerror = () => {
      console.error('Failed to load Google Maps');
    };
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    if (!mapRef.current || !path || path.length === 0 || !isLoaded) return;
    if (typeof google === 'undefined' || !google.maps || !google.maps.Map) return;

    try {
      // Create map if it doesn't exist
      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new google.maps.Map(mapRef.current, {
          center: path[0],
          zoom: 13,
          mapTypeId: 'terrain',
        });
      }

      // Remove old polyline if it exists
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
      }

      // Create new polyline
      const polyline = new google.maps.Polyline({
        path: path,
        strokeColor: '#0000FF',
        strokeOpacity: 0.8,
        strokeWeight: 3,
        map: mapInstanceRef.current,
      });

      polylineRef.current = polyline;

      // Fit bounds to show entire path
      const bounds = new google.maps.LatLngBounds();
      path.forEach(point => bounds.extend(point));
      mapInstanceRef.current.fitBounds(bounds);
    } catch (error) {
      console.error('Error initializing map:', error);
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
      }
    };
  }, [path, isLoaded]);

  return (
    <div>
      {!isLoaded && <p className="text-gray-600 mb-2">Loading map...</p>}
      <div ref={mapRef} style={{ height: '500px', width: '100%' }} />
    </div>
  );
};

const ActivityMerger = () => {
  const [files, setFiles] = useState<File[]>([]);
  const [individualActivities, setIndividualActivities] = useState<Array<{ fileName: string; points: Array<{ lat: number; lng: number; time?: string }> }>>([]);
  const [mergedData, setMergedData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      setFiles(Array.from(event.target.files));
      setError(null);
    }
  };

  const handleMergeClick = () => {
    if (files.length < 2) {
      setError('Please select at least two files to merge.');
      return;
    }

    const parsedFiles: any[] = [];
    let filesProcessed = 0;

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          try {
            const gpxText = event.target.result as string;
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(gpxText, 'text/xml');
            
            // Check for parsing errors
            const parserError = xmlDoc.querySelector('parsererror');
            if (parserError) {
              throw new Error('Invalid GPX file format');
            }

            // Extract track points from GPX
            const trackPoints: Array<{ lat: number; lng: number; time?: string }> = [];
            const trkpts = xmlDoc.querySelectorAll('trkpt');
            
            trkpts.forEach((trkpt) => {
              const lat = parseFloat(trkpt.getAttribute('lat') || '0');
              const lon = parseFloat(trkpt.getAttribute('lon') || '0');
              const timeElement = trkpt.querySelector('time');
              const time = timeElement?.textContent || undefined;
              
              if (lat && lon) {
                trackPoints.push({ lat, lng: lon, time });
              }
            });

            parsedFiles.push({ fileName: file.name, points: trackPoints });
            filesProcessed++;

            if (filesProcessed === files.length) {
              // Store individual activities
              setIndividualActivities(parsedFiles);

              // Sort all points by time if available
              const allPoints = parsedFiles
                .flatMap(pf => pf.points)
                .sort((a, b) => {
                  if (a.time && b.time) {
                    return new Date(a.time).getTime() - new Date(b.time).getTime();
                  }
                  return 0;
                });

              // Calculate date range
              let dateRange = null;
              const pointsWithTime = allPoints.filter(p => p.time);
              if (pointsWithTime.length > 0) {
                const startDate = new Date(pointsWithTime[0].time!);
                const endDate = new Date(pointsWithTime[pointsWithTime.length - 1].time!);
                dateRange = {
                  start: startDate.toLocaleDateString('en-US', { 
                    year: 'numeric', 
                    month: 'short', 
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  }),
                  end: endDate.toLocaleDateString('en-US', { 
                    year: 'numeric', 
                    month: 'short', 
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })
                };
              }

              setMergedData({
                records: allPoints,
                fileCount: files.length,
                dateRange,
              });
            }
          } catch (err) {
            setError(`Error parsing file: ${file.name}`);
            console.error(err);
            filesProcessed++;
          }
        }
      };
      reader.readAsText(file);
    });
  };

  const path = mergedData?.records?.map((record: any) => ({
    lat: record.lat,
    lng: record.lng,
  }));

  return (
    <div className="w-full px-4 py-4">
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold mb-2">Garmin Snowboard Activity Merger</h1>
        <p className="text-lg text-gray-600">
          Upload your GPX files to merge them and visualize the result on Google Maps.
        </p>
      </div>

      <div className="bg-white p-6 rounded-lg shadow-md mb-8">
        <div className="flex items-center space-x-4">
          <input
            type="file"
            multiple
            accept=".gpx"
            onChange={handleFileChange}
            className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
          />
          <button
            onClick={handleMergeClick}
            className="px-6 py-2 bg-blue-600 text-white font-semibold rounded-full hover:bg-blue-700 disabled:bg-gray-400"
            disabled={files.length === 0}
          >
            Merge Files
          </button>
        </div>
        {error && <p className="text-red-500 mt-2">{error}</p>}
      </div>

      {/* Merged Activity */}
      {mergedData && (
        <div className="bg-white p-6 rounded-lg shadow-md mb-8">
          <h2 className="text-2xl font-bold mb-4">Merged Activity (All Tracks Combined)</h2>
          <div className="mb-4">
            <p className="text-gray-700">Total Track Points: {mergedData.records.length} from {mergedData.fileCount} files</p>
            {mergedData.dateRange && (
              <p className="text-gray-700">Date Range: {mergedData.dateRange.start} to {mergedData.dateRange.end}</p>
            )}
          </div>
          {path && path.length > 0 ? (
            <GoogleMapComponent path={path} />
          ) : (
            <p>No position data found in the merged files.</p>
          )}
        </div>
      )}

      {/* Individual Activities - Side by Side */}
      {individualActivities.length > 0 && (
        <div className="mb-8">
          <h2 className="text-3xl font-bold mb-6">Individual Activities</h2>
          <div className="flex gap-6 overflow-x-auto">
            {individualActivities.map((activity, index) => {
              const activityPath = activity.points.map(p => ({ lat: p.lat, lng: p.lng }));
              const activityDate = activity.points[0]?.time 
                ? new Date(activity.points[0].time).toLocaleDateString('en-US', { 
                    year: 'numeric', 
                    month: 'short', 
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit'
                  })
                : 'Unknown date';
              
              return (
                <div key={index} className="bg-white p-6 rounded-lg shadow-md flex-1 min-w-[400px]">
                  <h3 className="text-xl font-semibold mb-2">Activity {index + 1}</h3>
                  <p className="text-sm text-gray-600 mb-1 truncate" title={activity.fileName}>{activity.fileName}</p>
                  <p className="text-sm text-gray-700 mb-2">Date: {activityDate}</p>
                  <p className="mb-4 text-gray-600">Track Points: {activity.points.length}</p>
                  {activityPath.length > 0 ? (
                    <GoogleMapComponent path={activityPath} />
                  ) : (
                    <p className="text-gray-500">No GPS data available</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default ActivityMerger;
