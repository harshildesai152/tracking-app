package expo.modules.groupnearby

import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.ConnectionsClient
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import com.google.android.gms.nearby.connection.Strategy
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.ConcurrentHashMap

/**
 * Passes short group ride messages between phones close to each other with
 * Google Nearby Connections (Bluetooth and Wi-Fi, no internet needed).
 *
 * Every phone advertises and discovers at the same time. Phones only connect
 * to others that show the same group tag, a short value worked out from the
 * group code; the messages themselves are encrypted in JavaScript.
 */
class GroupNearbyModule : Module() {
  private var client: ConnectionsClient? = null
  @Volatile private var tag: String = ""
  @Volatile private var running = false
  private val connected: MutableSet<String> = ConcurrentHashMap.newKeySet()
  private val pending: MutableSet<String> = ConcurrentHashMap.newKeySet()

  private fun tagBytes(): ByteArray = tag.toByteArray(Charsets.UTF_8)

  private fun emitPeers() {
    try {
      sendEvent("onPeers", mapOf("count" to connected.size))
    } catch (_: Throwable) {
      // The JavaScript side is gone.
    }
  }

  private val payloads = object : PayloadCallback() {
    override fun onPayloadReceived(endpointId: String, payload: Payload) {
      if (!running || payload.type != Payload.Type.BYTES) return
      val bytes = payload.asBytes() ?: return
      if (bytes.isEmpty() || bytes.size > MAX_BYTES) return
      try {
        sendEvent("onMessage", mapOf("from" to endpointId, "data" to String(bytes, Charsets.UTF_8)))
      } catch (_: Throwable) {
      }
    }

    override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {}
  }

  private val lifecycle = object : ConnectionLifecycleCallback() {
    override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
      val c = client ?: return
      if (!running || String(info.endpointInfo, Charsets.UTF_8) != tag) {
        c.rejectConnection(endpointId)
        return
      }
      c.acceptConnection(endpointId, payloads).addOnFailureListener { pending.remove(endpointId) }
    }

    override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
      pending.remove(endpointId)
      if (result.status.isSuccess) {
        connected.add(endpointId)
        emitPeers()
      }
    }

    override fun onDisconnected(endpointId: String) {
      connected.remove(endpointId)
      pending.remove(endpointId)
      emitPeers()
    }
  }

  private val discovery = object : EndpointDiscoveryCallback() {
    override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
      val c = client ?: return
      if (!running || String(info.endpointInfo, Charsets.UTF_8) != tag) return
      if (connected.contains(endpointId) || !pending.add(endpointId)) return
      c.requestConnection(tagBytes(), endpointId, lifecycle).addOnFailureListener { pending.remove(endpointId) }
    }

    override fun onEndpointLost(endpointId: String) {
      pending.remove(endpointId)
    }
  }

  private fun stopAll() {
    running = false
    val c = client
    if (c != null) {
      try {
        c.stopAdvertising()
        c.stopDiscovery()
        c.stopAllEndpoints()
      } catch (_: Throwable) {
      }
    }
    val had = connected.isNotEmpty()
    connected.clear()
    pending.clear()
    if (had) emitPeers()
  }

  override fun definition() = ModuleDefinition {
    Name("GroupNearby")

    Events("onMessage", "onPeers")

    /** Whether this phone has Google Play services, which Nearby needs. */
    Function("isSupported") {
      val ctx = appContext.reactContext ?: return@Function false
      try {
        GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx) == ConnectionResult.SUCCESS
      } catch (_: Throwable) {
        false
      }
    }

    /** Starts looking for, and being found by, phones in the same group. */
    AsyncFunction("start") { serviceId: String, groupTag: String, promise: Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) {
        promise.reject("no_context", "The app is not ready", null)
        return@AsyncFunction
      }
      stopAll()
      tag = groupTag
      val c = Nearby.getConnectionsClient(ctx)
      client = c
      running = true
      val adv = AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build()
      c.startAdvertising(tagBytes(), serviceId, lifecycle, adv)
        .addOnSuccessListener {
          val disc = DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build()
          c.startDiscovery(serviceId, discovery, disc)
            .addOnSuccessListener { promise.resolve(null) }
            .addOnFailureListener { e ->
              stopAll()
              promise.reject("discovery_failed", e.message ?: "Could not look for phones close by", e)
            }
        }
        .addOnFailureListener { e ->
          stopAll()
          promise.reject("advertising_failed", e.message ?: "Could not be found by phones close by", e)
        }
    }

    /** Sends a short text to every connected phone. Returns how many it went to. */
    Function("send") { data: String ->
      val c = client ?: return@Function 0
      val to = connected.toList()
      if (!running || to.isEmpty()) return@Function 0
      val bytes = data.toByteArray(Charsets.UTF_8)
      if (bytes.size > MAX_BYTES) return@Function 0
      c.sendPayload(to, Payload.fromBytes(bytes))
      to.size
    }

    Function("peerCount") { connected.size }

    Function("stop") { stopAll() }

    OnDestroy { stopAll() }
  }

  companion object {
    private const val MAX_BYTES = 4096
  }
}
