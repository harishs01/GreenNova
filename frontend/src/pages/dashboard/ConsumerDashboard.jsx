import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Leaf, ShoppingBag, Search, RefreshCw, LogOut, Store, AlertCircle, ArrowRight, Sprout } from "lucide-react";

import { auth } from "../../config/firebase";
import AddressSelector from "../../components/consumer/AddressSelector";

import {
  getAddresses,
  getNearbyProducts,
} from "../../services/addressService";
import { sellerError } from "../../services/sellerService";
import {
  validListings, readCart, persistCart, setCartQuantity, cartDetails, sellerName,
} from "../../services/consumerCart";
import ProductCard from "../../components/consumer/ProductCard";
import ProductDetailsModal from "../../components/consumer/ProductDetailsModal";
import { Orders } from "../../components/Orders";
import CartPanel from "../../components/consumer/CartPanel";
import ConsumerPrebooking from "../../components/prebooking/ConsumerPrebooking";
import "../../styles/consumer/marketplace.css";

export default function ConsumerDashboard() {
  const [uid, setUid] = useState(auth.currentUser?.uid || null);
  useEffect(() => auth.onAuthStateChanged(user => setUid(user?.uid || null)), []);
  if (!uid) return null;
  return <ConsumerWorkspace key={uid} uid={uid}/>;
}

function ConsumerWorkspace({ uid }) {
  const navigate = useNavigate();
  const [page, setPage] = useState("marketplace");
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState(() => readCart(uid));
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState("nearest");
  const [selectedId, setSelectedId] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [loadingAddresses, setLoadingAddresses] = useState(true);
  const request = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const refreshAddresses = useCallback(async () => {
    const id = ++request.current;
    const current = () => request.current === id && auth.currentUser?.uid === uid;
    setLoadingAddresses(true);
    setLoading(true);
    setProducts([]);
    setSelectedId(null);
    setNotice("");
    setError("");

    let address;
    try {
      const data = await getAddresses();
      if (!current()) return;
      if (!Array.isArray(data?.addresses)) throw new Error("Invalid address response.");
      address = data.addresses.find(a => a.id === data.selected_address_id) || null;
      setAddresses(data.addresses);
      setSelectedAddress(address);
    } catch (err) {
      if (!current()) return;
      setSelectedAddress(null);
      setAddresses([]);
      setError("Could not load saved addresses. Please retry.");
      setLoading(false);
      throw err;
    } finally {
      if (current()) setLoadingAddresses(false);
    }

    if (!address) {
      setLoading(false);
      return;
    }
    try {
      const data = await getNearbyProducts(address.id);
      if (!current()) return;
      if (data.address_id !== address.id) throw new Error("Delivery address changed.");
      setProducts(validListings(data.listings));
    } catch (err) {
      if (current()) setError(sellerError(err) || "Could not load nearby products.");
    } finally {
      if (current()) setLoading(false);
    }
  }, [uid]);

  // Address errors are shown here and also reported to the open address dialog.
  const reload = useCallback(() => {
    refreshAddresses().catch(() => {});
  }, [refreshAddresses]);

  useEffect(() => {
    reload();
    return () => { request.current += 1; };
  }, [reload]);

  useEffect(() => { setStorageError(!persistCart(uid, cart)); }, [uid, cart]);

  const ready = Boolean(selectedAddress) && !loading && !error;
  const currentProducts = products;
  const details = useMemo(() => cartDetails(cart, currentProducts), [cart, currentProducts]);
  const cartById = useMemo(() => new Map(cart.map(line => [line.listingId, line.quantityG])), [cart]);
  const selected = currentProducts.find(item => item.listing_id === selectedId);
  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    const result = products.filter(item => (source === "all" || item.owner_type === source) &&
      [item.crop_name, item.category, item.description, sellerName(item), item.project_name]
        .some(value => typeof value === "string" && value.toLowerCase().includes(text)));
    // Nearby listings arrive in nearest-first order.
    if (sort === "latest") result.sort((a,b) =>
      (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
    if (sort === "price-low") result.sort((a,b) => a.price_per_kg_paise - b.price_per_kg_paise);
    if (sort === "price-high") result.sort((a,b) => b.price_per_kg_paise - a.price_per_kg_paise);
    if (sort === "name") result.sort((a,b) => a.crop_name.localeCompare(b.crop_name));
    return result;
  }, [products, query, source, sort]);

  function add(product, grams) {
    if (!ready || !Number.isSafeInteger(grams) || grams <= 0) return;
    setCart(previous => {
      const current = previous.find(x => x.listingId === product.listing_id)?.quantityG || 0;
      return setCartQuantity(previous, product, current + grams);
    });
    setNotice(`${product.crop_name} added to cart.`);
  }

  const changeQuantity = (product, grams) => {
    if (ready) setCart(previous => setCartQuantity(previous, product, grams));
  };
  const remove = (id) => setCart(previous => previous.filter(line => line.listingId !== id));
  const browse = () => { setPage("marketplace"); setNotice(""); };
  async function logout() {
    setSigningOut(true);
    try { await auth.signOut(); navigate("/login"); }
    catch (err) { setNotice(sellerError(err)); }
    finally { setSigningOut(false); }
  }

  return <main className="cn-root">
    <header className="cn-header">
      <button type="button" className="cn-brand" onClick={browse}><Leaf size={29}/><span>GREENNOVA</span></button>
      <nav className="cn-nav" aria-label="Consumer navigation">
        <button type="button" className={`cn-nav-btn ${page === "marketplace" ? "active" : ""}`}
          onClick={browse}><Store size={18}/>Marketplace</button>
        <button type="button" className={`cn-nav-btn ${page === "cart" ? "active" : ""}`}
          onClick={() => { setPage("cart"); setNotice(""); }}><ShoppingBag size={18}/>Cart <span className="cn-count">{cart.length}</span></button>
        <button type="button" className={`cn-nav-btn ${page === "prebooking" ? "active" : ""}`}
          onClick={() => {setPage("prebooking");setSelectedId(null);}}>Pre-Booking</button>
        <button type="button" className={`cn-nav-btn ${page === "bookings" ? "active" : ""}`}
          onClick={() => {setPage("bookings");setSelectedId(null);}}>My Pre-Bookings</button>
        <button type="button" className={page === "orders" ? "cn-nav-btn active" : "cn-nav-btn"}
          onClick={() => { setPage("orders"); setNotice(""); }}>My orders</button>
        <button type="button" className="cn-nav-btn cn-logout" onClick={logout} disabled={signingOut}>
          <LogOut size={18}/>{signingOut ? "Signing out..." : "Sign out"}
        </button>
      </nav>
    </header>
    <div className="cn-main">
      {page === "orders" ? <>
        {notice && <p className="cn-notice" role="status">{notice}</p>}
        <Orders uid={uid} onChange={reload}/>
      </> : ["prebooking", "bookings"].includes(page) ? <>
        <AddressSelector addresses={addresses} selectedAddress={selectedAddress} onRefresh={refreshAddresses}/>
        <ConsumerPrebooking uid={uid} page={page} address={selectedAddress} onRefresh={reload}
          onPlaced={() => {setPage("orders");reload();setNotice("Pre-booking order placed. Pay on delivery.");}}/>
      </> : <>
      <AddressSelector
        addresses={addresses}
        selectedAddress={selectedAddress}
        onRefresh={refreshAddresses}
      />
      {page === "marketplace" && <section className="cn-hero">
        <div className="cn-hero-copy">
          <h1>Garden-grown.<br/>Closer to home.</h1>
          <p>Discover produce listed by individual growers and farming communities.</p>
          <button type="button" className="cn-primary" onClick={() => document.getElementById("cn-catalog")?.scrollIntoView?.({behavior:"smooth"})}>
            Explore produce <ArrowRight size={18}/>
          </button>
        </div>
      </section>}
      <div className="cn-page-heading" id="cn-catalog">
        <div><h2>{page === "cart" ? "Your cart" : "Fresh produce"}</h2>
          <p>{page === "cart" ? "Check your address and quantities before checkout." : "Find growers and community farms delivering to your address."}</p></div>
        <button type="button" className="cn-secondary" onClick={reload} disabled={loading}><RefreshCw size={17}/>Refresh</button>
      </div>
      {notice && <div className="cn-notice" role="status">{notice}</div>}
      {storageError && <div className="cn-alert" role="status">Cart storage is unavailable. Your cart will not persist after reload.</div>}
      {error && <div className="cn-alert" role="alert"><AlertCircle size={19}/>{error}
        <button className="cn-secondary" onClick={reload}>Retry</button></div>}
      {loading && <div className="cn-empty" role="status">
        {loadingAddresses ? "Loading saved addresses..." : "Checking nearby produce..."}
      </div>}
      {!loading && !error && !selectedAddress && <section className="cn-empty">
        <Sprout size={48}/>
        <h3>Choose a delivery address</h3>
        <p>Use the address selector above to add or select an address and check local availability.</p>
      </section>}
      {page === "marketplace" && ready && <>
        <section className="cn-controls" aria-label="Marketplace filters">
          <div className="cn-search"><Search size={19}/><input type="search" aria-label="Search produce" placeholder="Search vegetables, farms..." value={query}
            onChange={event => setQuery(event.target.value)}/></div>
          <div className="cn-filters">
            {[["all","All produce"],["individual","Individual growers"],["community","Community farms"]].map(([value,label]) =>
              <button type="button" key={value} aria-pressed={source === value}
                className={source === value ? "cn-filter active" : "cn-filter"}
                onClick={() => setSource(value)}>{label}</button>)}
          </div>
          <label className="cn-sort">Sort
            <select aria-label="Sort products" value={sort} onChange={event => setSort(event.target.value)}>
              <option value="nearest">Nearest first</option>
              <option value="latest">Latest listings</option><option value="price-low">Price: low to high</option>
              <option value="price-high">Price: high to low</option><option value="name">Product name</option>
            </select>
          </label>
        </section>
        {filtered.length ? <>
            <p className="cn-result-count">{filtered.length} product{filtered.length === 1 ? "" : "s"} found</p>
            <section className="cn-products" aria-label="Available products">
              {filtered.map(product => <ProductCard key={product.listing_id} product={product}
                inCart={cartById.get(product.listing_id) || 0} onDetails={setSelectedId} onAdd={add} disabled={!ready}/>)}
            </section>
          </> : <section className="cn-empty"><Sprout size={48}/><h3>{products.length ? "No matching produce" : "No produce available for this address"}</h3>
            <p>{query || source !== "all" ? "Try a different search or filter." : "Try another saved address or check back later."}</p>
            {(query || source !== "all") && <button className="cn-secondary" onClick={() => { setQuery(""); setSource("all"); }}>Clear filters</button>}
          </section>}
      </>}
      {page === "cart" && ready && <CartPanel details={details} ready={ready} onQuantity={changeQuantity} onRemove={remove} onBrowse={browse}
        uid={uid} address={selectedAddress} onRefresh={reload}
        onPlaced={result => {
          persistCart(uid, []);
          setCart([]);
          setPage("orders");
          reload();
          setNotice("Order placed · " + result.orders.length + " item(s). Pay the seller on delivery.");
        }}/>}
      </>}
    </div>
    {selected && <ProductDetailsModal key={selected.listing_id} product={selected} inCart={cartById.get(selected.listing_id)||0}
      ready={ready} onClose={() => setSelectedId(null)} onAdd={add}/>}
  </main>;
}


