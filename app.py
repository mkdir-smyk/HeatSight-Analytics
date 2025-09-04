from flask import Flask, render_template, request, jsonify
from flask_sqlalchemy import SQLAlchemy
import json
import time
from datetime import datetime, timedelta

app = Flask(__name__)

#app.config['SQLALCHEMY_DATABASE_URI'] = 'postgresql://user:password@localhost/your-db-name'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

db = SQLAlchemy(app)

class Event(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    page_path = db.Column(db.String(255), nullable=False)
    event_type = db.Column(db.String(50), nullable=False)
    x = db.Column(db.Integer, nullable=True)
    y = db.Column(db.Integer, nullable=True)
    intensity = db.Column(db.Float, default=0.5)
    duration = db.Column(db.Integer, default=0) 
    timestamp = db.Column(db.Integer, nullable=False)
    
    def __repr__(self):
        return f'<Event {self.event_type} on {self.page_path}>'

with app.app_context():
    db.create_all()

@app.route('/')
def index():
    """Serves the main application page."""
    return render_template('index.html')

@app.route('/api/capture', methods=['POST'])
def capture_data():
    """
    Receives batched user interaction data from the frontend and stores it in the database.
    """
    try:
        data = request.json
        if not data:
            return jsonify({'status': 'error', 'message': 'No data received'}), 400

        page_path = data.get('page_path', 'default')
        events = data.get('events', [])

        processed_events = []
        for event in events:
            new_event = Event(
                page_path=page_path,
                event_type=event['type'],
                x=event.get('x'),
                y=event.get('y'),
                intensity=event.get('intensity', 0.5),
                duration=event.get('duration', 0),
                timestamp=int(time.time())
            )
            processed_events.append(new_event)
        
        db.session.add_all(processed_events)
        db.session.commit()

        print(f"Received {len(events)} events for page: {page_path}")
        return jsonify({'status': 'success', 'message': 'Data received and stored'})
    except Exception as e:
        print(f"Error processing data: {e}")
        return jsonify({'status': 'error', 'message': str(e)}), 500

@app.route('/api/heatmap_data')
def get_heatmap_data():
    """
    Provides aggregated heatmap data from the database for heatmap rendering.
    Now includes intensity for different event types.
    """
    page_path = request.args.get('page_path', 'default')
    
    time_threshold = int(time.time()) - 24 * 60 * 60
    
    events = Event.query.filter(
        Event.page_path == page_path, 
        Event.timestamp >= time_threshold,
        Event.x.isnot(None),
        Event.y.isnot(None)
    ).all()
    
    heatmap_data = []
    for event in events:

        if event.event_type == 'click':
            value = event.intensity * 1.5 if event.intensity else 1.5
        elif event.event_type == 'dwell':
            value = min(2.0, 1.0 + (event.duration / 2000)) if event.duration else 1.2
        else:
            value = event.intensity if event.intensity else 0.5
            
        heatmap_data.append({
            'x': event.x, 
            'y': event.y, 
            'value': value,
            'type': event.event_type
        })
    
    return jsonify(heatmap_data)

if __name__ == '__main__':
    app.run(debug=True)