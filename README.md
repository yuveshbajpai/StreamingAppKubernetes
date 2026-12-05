StreamingApp on Azure Kubernetes Service

This project is based on the StreamingApp container orchestration
assignment. I took the original multi-service application and deployed
it on Microsoft Azure using Docker, Azure Container Registry (ACR),
Azure Kubernetes Service (AKS), Kubernetes and Helm.

The main goal was to understand how a real application made up of
several services can be packaged, deployed, exposed and managed on
Kubernetes. I also worked on scaling, updating and rolling back one of
the services.

What is StreamingApp?

StreamingApp is a video streaming application. It has a React frontend
and four Node.js backend services. Each backend service has its own
responsibility, while MongoDB is used to store application data.

The application includes:

-   User registration and login
-   Video catalogue and video details
-   Video streaming and thumbnail retrieval
-   Video administration and media upload
-   Real-time chat using Socket.IO

Instead of running everything as one application, each part is packaged
into its own Docker image and deployed separately to Kubernetes.

Architecture

The application runs in an AKS cluster. Users access it through one
public Gateway address. The Gateway sends each request to the correct
service based on the URL path.

  

Services used in the application

  ---------------------------------------------------------------------
  Service                                     Port What it does
  -------------------- --------------------------- --------------------
  Frontend                                      80 Displays the React
                                                   application and
                                                   sends API requests

  Auth Service                                3001 Handles
                                                   registration, login
                                                   and JWT
                                                   authentication

  Streaming Service                           3002 Handles video
                                                   listings, playback
                                                   and thumbnails

  Admin Service                               3003 Handles video
                                                   administration and
                                                   upload access

  Chat Service                                3004 Handles chat APIs
                                                   and real-time
                                                   messaging

  MongoDB                                    27017 Stores application
                                                   data
  ---------------------------------------------------------------------

The backend services communicate with MongoDB through its Kubernetes
Service. The database is not exposed through the public Gateway.

Tools and services used

-   React and Nginx – frontend application and web server
-   Node.js and Express – backend services
-   MongoDB – application database
-   Docker – building container images
-   Azure Container Registry – storing the images
-   Azure Kubernetes Service – running the application containers
-   Kubernetes – Deployments, Services, Secrets, ConfigMaps, storage and
    scaling
-   Helm – packaging and managing the Kubernetes deployment
-   Kubernetes Gateway API – routing incoming traffic to the application
    services
-   Azure Blob Storage – storing videos and thumbnails
-   Microsoft Entra Workload Identity – allowing selected pods to access
    Azure Storage
-   Azure CLI, kubectl and Helm CLI – managing the Azure and Kubernetes
    resources

Azure resources created

These are the resource names used during my deployment:

  Resource               Name
  ---------------------- -------------------------
  Resource group         rg-streamingapp-dev
  Region                 centralindia
  Container Registry     streamingappacr2026
  AKS cluster            aks-streamingapp-dev
  AKS node pool          nodepool1
  Node VM size           Standard_D2s_v6
  Kubernetes namespace   streamingapp
  Storage account        streamingappstorage2026
  Managed identity       streamingapp-identity

Two containers were created in the Storage Account:

-   videos
-   thumbnails

The public Gateway address used during testing was http://4.188.64.43.
This address can change if the Gateway or cluster is recreated, so check
the current Gateway address before using it.

Container images

I built separate Docker images for the frontend and each backend
service, then pushed them to ACR.

  -------------------------------------------------------------------------------------
  Application      ACR image                                           Tag used
  component                                                            
  ---------------- --------------------------------------------------- ----------------
  Frontend         streamingappacr2026.azurecr.io/streaming-frontend   1.0.3

  Auth Service     streamingappacr2026.azurecr.io/streaming-auth       1.0.0

  Streaming        streamingappacr2026.azurecr.io/streaming-stream     1.0.0, 1.0.1
  Service                                                              

  Admin Service    streamingappacr2026.azurecr.io/streaming-admin      1.0.0

  Chat Service     streamingappacr2026.azurecr.io/streaming-chat       1.0.0
  -------------------------------------------------------------------------------------

The Streaming Service 1.0.1 image was created and pushed specifically to
demonstrate an application update. After the rollback exercise, the
intended running version was restored to 1.0.0.

How the application is routed

The application uses the Kubernetes Gateway API through the AKS
Application Routing / Istio integration. The Gateway provides one entry
point instead of exposing each backend service separately.

  URL path         Service
  ---------------- -------------------
  /                Frontend
  /api             Auth Service
  /api/streaming   Streaming Service
  /api/admin       Admin Service
  /api/chat        Chat Service
  /socket.io       Chat Service

The backend Services are ClusterIP services, so they are reachable
inside the cluster. The Gateway handles incoming application traffic.

To check the routing resources:

    kubectl get gateway -n streamingapp
    kubectl get httproute -n streamingapp
    kubectl describe gateway streamingapp-gateway -n streamingapp
    kubectl describe httproute streamingapp-routes -n streamingapp

Database and media storage

MongoDB

MongoDB runs inside the AKS cluster as a StatefulSet. I created a
PersistentVolumeClaim requesting 8 GiB of storage using the managed-csi
StorageClass.

The database is exposed internally through the mongodb Service on port
27017. The application connection string is stored in a Kubernetes
Secret rather than being written directly into the deployment file.

Useful commands:

    kubectl get statefulset,pods,services,pvc -n streamingapp
    kubectl describe pvc mongodb-pvc -n streamingapp

Azure Blob Storage

I adapted the Streaming and Admin services to use the Azure Blob Storage
SDK. The Storage Account has separate containers for video files and
thumbnails.

The Streaming Service reads media from Blob Storage. The Admin Service
generates time-limited user-delegation SAS access for uploads.

Workload Identity

I enabled the AKS OIDC issuer and Workload Identity. I then created a
managed identity and configured federated credentials for the Kubernetes
ServiceAccounts used by the Streaming and Admin services.

The identity was given the required Blob Storage data permissions. This
means the services can authenticate to Azure without storing a Storage
Account access key inside their Docker images.

The Kubernetes ServiceAccounts are:

-   streamingservice-sa
-   adminservice-sa

Kubernetes configuration

The application is deployed in the streamingapp namespace.

The Kubernetes resources include:

-   Deployments for the frontend and four backend services
-   ClusterIP Services for internal communication
-   A MongoDB StatefulSet and PersistentVolumeClaim
-   A ConfigMap for non-sensitive application configuration
-   Secrets for the JWT secret and database connection details
-   Gateway and HTTPRoute resources for application routing
-   A HorizontalPodAutoscaler for the Streaming Service

The application Deployments also define container ports, resource
requests and limits, and health checks where configured.

To check the deployed resources:

    kubectl get pods -n streamingapp
    kubectl get deployments -n streamingapp
    kubectl get services -n streamingapp
    kubectl get pvc -n streamingapp

Helm chart

I created a Helm chart in the streamingapp directory so the application
resources can be managed together.

The main files are:

    streamingapp/
    ├── Chart.yaml
    ├── values.yaml
    └── templates/
        ├── deployment.yaml
        ├── service.yaml
        ├── gateway.yaml
        ├── httproute.yaml
        └── hpa.yaml

values.yaml contains the configurable settings, such as image names and
tags, replica settings, ports, resource settings, storage configuration
and autoscaling values. The templates use these values to generate the
Kubernetes resources.

Before deploying, I checked the chart with:

    helm lint .\streamingapp
    helm template streamingapp .\streamingapp -n streamingapp

The release was installed and upgraded with:

    helm upgrade --install streamingapp .\streamingapp `
      -n streamingapp `
      --server-side=true `
      --force-conflicts `
      --wait `
      --timeout 5m

I used server-side apply and conflict resolution because some Kubernetes
resources had previously been created or modified with kubectl. These
options should be used carefully because they allow Helm to take
ownership of conflicting fields.

To check the Helm release:

    helm list -n streamingapp
    helm status streamingapp -n streamingapp
    helm history streamingapp -n streamingapp

Scaling the Streaming Service

I configured a HorizontalPodAutoscaler for the Streaming Service.

  HPA setting                Value
  ------------------------ -------
  Minimum replicas               1
  Maximum replicas               3
  CPU utilization target       70%

The HPA uses CPU metrics to decide whether to increase or decrease the
number of Streaming Service pods. I also checked that pod metrics were
available using kubectl top pods.

Commands used to inspect scaling:

    kubectl get hpa -n streamingapp
    kubectl describe hpa streamingservice-hpa -n streamingapp
    kubectl top pods -n streamingapp

During testing, the HPA showed valid CPU metrics and scaled the
Streaming Service down from two replicas to one when CPU usage was below
the target.

Rolling update and rollback

I also tested how to release a new version of a service and return to
the previous version if needed.

First, I built and pushed the Streaming Service image with tag 1.0.1. I
changed the image tag in the Helm values file and ran a Helm upgrade.
Kubernetes then performed a rolling update.

I checked the rollout with:

    kubectl rollout status deployment/streamingservice -n streamingapp

I verified the image used by the Deployment with:

    kubectl get deployment streamingservice -n streamingapp `
      -o jsonpath="{.spec.template.spec.containers[0].image}"

After that, I checked the Helm history. Revision 5 had the 1.0.0 image
and revision 6 had the 1.0.1 image.

The first rollback attempt reported a conflict on the Deployment replica
count because the HPA was managing that field. I retried the rollback
using server-side apply with conflict resolution, and it completed
successfully:

    helm rollback streamingapp 5 `
      -n streamingapp `
      --server-side=true `
      --force-conflicts `
      --wait `
      --timeout 5m

Kubernetes confirmed that the Streaming Service rollout completed
successfully after the rollback.

To check the final image and release history:

    kubectl get deployment streamingservice -n streamingapp `
      -o jsonpath="{.spec.template.spec.containers[0].image}"

    helm history streamingapp -n streamingapp

The expected restored image is streaming-stream:1.0.0.

Setup and deployment commands

The following is the general workflow to connect to the Azure
environment and inspect the deployment. The Azure resources and
application images described above were already created during this
project.

1. Sign in to Azure

    az login
    az account show

If required, select the subscription you want to use:

    az account set --subscription "<SUBSCRIPTION_ID_OR_NAME>"

2. Connect to AKS

    az aks get-credentials `
      --resource-group rg-streamingapp-dev `
      --name aks-streamingapp-dev `
      --overwrite-existing

Check the connection:

    kubectl get nodes
    kubectl config current-context

3. Sign in to ACR

    az acr login --name streamingappacr2026

4. Validate and deploy with Helm

Run these commands from the project root:

    helm lint .\streamingapp

    helm upgrade --install streamingapp .\streamingapp `
      -n streamingapp `
      --server-side=true `
      --force-conflicts `
      --wait `
      --timeout 5m

5. Check application status

    kubectl get pods -n streamingapp
    kubectl get services -n streamingapp
    kubectl get hpa -n streamingapp
    kubectl get gateway,httproute -n streamingapp

Troubleshooting notes

A few commands that are useful when something does not start or route
correctly:

Check pod details and events:

    kubectl describe pod <POD_NAME> -n streamingapp

Check application logs:

    kubectl logs deployment/streamingservice -n streamingapp

You can replace streamingservice with authservice, adminservice,
chatservice or frontend.

Check logs from the previous crashed container:

    kubectl logs <POD_NAME> -n streamingapp --previous

Check Gateway and route status:

    kubectl describe gateway streamingapp-gateway -n streamingapp
    kubectl describe httproute streamingapp-routes -n streamingapp

For image pull failures, check the image name and tag in the Deployment
and confirm AKS can pull from ACR. For database errors, check the
MongoDB pod, Service and Secret references. For Blob Storage access
errors, check the Workload Identity configuration and role assignments.

Work completed

The main work completed for this project includes:

-   Forked and cloned the StreamingApp repository.
-   Prepared the local environment with VS Code, Docker Desktop and
    Azure CLI.
-   Created the Azure resource group, ACR, AKS cluster and Storage
    Account.
-   Built Docker images for the React frontend and all four backend
    services.
-   Pushed the application images to Azure Container Registry.
-   Created the Kubernetes namespace and application configuration.
-   Deployed the application services using Kubernetes Deployments and
    Services.
-   Deployed MongoDB with persistent storage.
-   Configured Kubernetes ConfigMaps and Secrets.
-   Updated the Streaming and Admin services to use Azure Blob Storage.
-   Configured Workload Identity for the services that access Blob
    Storage.
-   Exposed the application through a Gateway and HTTPRoutes.
-   Created a Helm chart to manage the Kubernetes resources.
-   Installed and upgraded the application using Helm.
-   Configured and checked CPU-based autoscaling for the Streaming
    Service.
-   Built and deployed a new Streaming Service image version.
-   Tested a Helm rollback to the previous image version.
-   Verified the Kubernetes rollout after the rollback.

Screenshots for the project submission

I recommend adding screenshots of the actual deployment to a folder
named docs/screenshots. These will make it easier to review the work.

Some useful screenshots to include:

1.  Azure resources in the resource group
2.  ACR repositories and image tags
3.  Running Kubernetes pods
4.  Kubernetes Services
5.  MongoDB StatefulSet and PVC
6.  Gateway and HTTPRoute status
7.  Helm release status and history
8.  HPA configuration and replica count
9.  Streaming Service image update and rollout
10. Successful Helm rollback
11. Application login page
12. Video catalogue or playback page
13. Video upload page
14. Chat page

Once a screenshot is saved in the repository, it can be displayed in
this README. For example:

    ![Running application pods](docs/screenshots/kubernetes-pods.png)

Please make sure screenshots do not show passwords, tokens, connection
strings or other secrets.

Notes and possible improvements

This project uses Azure in place of the AWS services described in the
original assignment. The main replacements are ACR for ECR, AKS for EKS,
and Azure Blob Storage for S3.

There are a few things that could be added to make the deployment more
production-ready:

-   Configure HTTPS and a TLS certificate on the Gateway.
-   Enable Azure Monitor and Container Insights for cluster monitoring
    and centralized logs.
-   Add a CI/CD pipeline to build, scan, push and deploy images
    automatically.
-   Add container image vulnerability scanning and security checks to
    the pipeline.
-   Configure Kubernetes NetworkPolicies and review RBAC permissions.
-   Set up regular database backups and test recovery.
-   Run load tests to observe HPA scaling under traffic.
-   Review Blob Storage CORS settings if the browser uploads directly to
    Blob Storage.

These are listed as possible improvements, not as completed tasks unless
they have been separately configured and tested.

------------------------------------------------------------------------

Final note

This project gave me practical experience with containerizing a
multi-service application, deploying it to AKS, managing Kubernetes
resources through Helm, connecting workloads to Azure services using
Workload Identity, and performing scaling, rolling updates and
rollbacks.

The deployment and configuration details in this README are based on the
Azure environment used for this project. Before reusing the commands,
check that the resource names, image tags and Gateway address still
match your environment.
